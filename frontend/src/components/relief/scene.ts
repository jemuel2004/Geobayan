import extent from './extent.json';
import tiles from './land-tiles.json';
import { lookBetween, type Look } from './looks';
import { clamp, cross, dot, mix, multiply, normalize, perspective, viewFrom, type Mat4, type Vec3 } from './math';
import * as glsl from './shaders';

/** The middle of the country: the origin of the model and of the cells the API counts facilities in. */
export const ORIGIN = { lon: 122, lat: 12.6, lonScale: 0.97592 };

/** World position (degrees of latitude from the origin) of a place. */
export const toWorld = (lon: number, lat: number): [number, number] => [(lon - ORIGIN.lon) * ORIGIN.lonScale, lat - ORIGIN.lat];

const [WEST, SOUTH] = toWorld(extent.west, extent.south);
const [EAST, NORTH] = toWorld(extent.east, extent.north);
const SLAB = 0.17;
const RELIEF = 0.34;
/** Height of the tallest column. */
const TALLEST = 2.8;
const EDGE_LAYERS = 10;
/** Seconds one column takes to reach a new height. */
const GROW = 0.85;
const FOCAL = 1 / Math.tan((25 * Math.PI) / 360);

/** Places the picture must always show: the outermost islands and the tops of the tallest columns. */
const OUTLINE: Vec3[] = [
  [121.95, 20.95, 0.2],
  [120.55, 18.6, 0.3],
  [122.35, 18.5, 0.3],
  [119.75, 16.1, 0.3],
  [116.95, 7.9, 0.2],
  [119.3, 4.55, 0.2],
  [125.45, 5.3, 0.3],
  [126.65, 7.3, 0.3],
  [126.2, 9.6, 0.3],
  [125.85, 12.2, 0.3],
  [124.45, 13.9, 0.3],
  [121.0, 14.6, SLAB + TALLEST],
  [125.5, 7.1, 1.4],
].map(([lon, lat, z]) => [...toWorld(lon, lat), z] as Vec3);
const TARGET: Vec3 = [-0.1, 0.1, 0.2];

/** Where the model sits in the canvas, in CSS pixels. */
export interface Frame {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Where the viewer stands: degrees around the model (0 = south of it) and above the horizon. */
export interface Pose {
  azimuth: number;
  pitch: number;
}

type Uniform = number | number[] | Float32Array;

class Program {
  private readonly program: WebGLProgram;
  private readonly shaders: WebGLShader[];
  private uniforms = new Map<string, (value: Uniform) => void>();

  constructor(
    private readonly gl: WebGL2RenderingContext,
    vertex: string,
    fragment: string,
  ) {
    this.program = gl.createProgram();
    this.shaders = [vertex, fragment].map((source, i) => {
      const shader = gl.createShader(i === 0 ? gl.VERTEX_SHADER : gl.FRAGMENT_SHADER)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(this.program, shader);
      return shader;
    });
    gl.linkProgram(this.program);
  }

  /** False while the graphics driver is still preparing it in the background. */
  isCompiled(parallel: { COMPLETION_STATUS_KHR: number } | null): boolean {
    return !parallel || (this.gl.getProgramParameter(this.program, parallel.COMPLETION_STATUS_KHR) as boolean);
  }

  link(): void {
    const { gl, program } = this;
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const log = [gl.getProgramInfoLog(program), ...this.shaders.map((s) => gl.getShaderInfoLog(s))].filter(Boolean).join('\n');
      throw new Error(`3D model: ${log || 'the shaders could not be prepared'}`);
    }
    const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number;
    for (let i = 0; i < count; i += 1) {
      const info = gl.getActiveUniform(program, i)!;
      const at = gl.getUniformLocation(program, info.name);
      const set: Record<number, (v: Uniform) => void> = {
        [gl.FLOAT]: (v) => gl.uniform1f(at, v as number),
        [gl.INT]: (v) => gl.uniform1i(at, v as number),
        [gl.SAMPLER_2D]: (v) => gl.uniform1i(at, v as number),
        [gl.FLOAT_VEC2]: (v) => gl.uniform2fv(at, v as number[]),
        [gl.FLOAT_VEC3]: (v) => gl.uniform3fv(at, v as number[]),
        [gl.FLOAT_VEC4]: (v) => gl.uniform4fv(at, v as number[]),
        [gl.FLOAT_MAT4]: (v) => gl.uniformMatrix4fv(at, false, v as Float32Array),
      };
      this.uniforms.set(info.name.replace('[0]', ''), set[info.type]);
    }
  }

  /** Selects the program and sets the uniforms it has. */
  use(values: Record<string, Uniform>): void {
    this.gl.useProgram(this.program);
    for (const [name, set] of this.uniforms) set(values[name]);
  }

  dispose(): void {
    this.shaders.forEach((s) => this.gl.deleteShader(s));
    this.gl.deleteProgram(this.program);
  }
}

/** A hexagonal column of radius 1 and height 1 without its bottom: position and normal of each corner. */
function hexagon(): Float32Array<ArrayBuffer> {
  const out: number[] = [];
  const corner = (i: number): [number, number] => [Math.cos(((30 + 60 * i) * Math.PI) / 180), Math.sin(((30 + 60 * i) * Math.PI) / 180)];
  for (let i = 0; i < 6; i += 1) {
    const [a, b] = [corner(i), corner(i + 1)];
    const normal = normalize([a[0] + b[0], a[1] + b[1], 0]);
    out.push(...a, 0, ...normal, ...b, 0, ...normal, ...b, 1, ...normal);
    out.push(...a, 0, ...normal, ...b, 1, ...normal, ...a, 1, ...normal);
  }
  for (let i = 1; i < 5; i += 1) for (const p of [corner(0), corner(i), corner(i + 1)]) out.push(...p, 1, 0, 0, 1);
  return new Float32Array(out);
}

/** The tiles of the ground image with land on them, each split into detail x detail squares. */
function landMesh(detail: number): { points: Float32Array<ArrayBuffer>; corners: Uint16Array<ArrayBuffer> } {
  const bits = Uint8Array.from(atob(tiles.bits), (c) => c.charCodeAt(0));
  const across = tiles.columns * detail;
  const down = tiles.rows * detail;
  const index = new Map<number, number>();
  const points: number[] = [];
  const corners: number[] = [];
  const point = (x: number, y: number): number => {
    const key = y * (across + 1) + x;
    const known = index.get(key);
    if (known !== undefined) return known;
    const i = index.size;
    index.set(key, i);
    points.push(x / across, y / down);
    return i;
  };
  for (let t = 0; t < tiles.columns * tiles.rows; t += 1) {
    if (!(bits[t >> 3] & (1 << (t & 7)))) continue;
    const left = (t % tiles.columns) * detail;
    const top = Math.floor(t / tiles.columns) * detail;
    for (let y = top; y < top + detail; y += 1) {
      for (let x = left; x < left + detail; x += 1) {
        const [a, b, c, d] = [point(x, y), point(x + 1, y), point(x, y + 1), point(x + 1, y + 1)];
        corners.push(a, c, b, b, c, d);
      }
    }
  }
  return { points: new Float32Array(points), corners: new Uint16Array(corners) };
}

interface Mesh {
  vao: WebGLVertexArrayObject;
  count: number;
}

/**
 * The Philippines as a physical model on the open sea: land cut out along the real coastline and lifted by the real
 * elevation, and one column per cell of the honeycomb. Plain WebGL 2, drawn over the page itself.
 *
 * It draws only while something changes or the model sways, at half the rate of the screen when it only sways, not at
 * all off screen or in a hidden tab, and in a lower resolution on a computer that cannot keep up.
 */
export class ReliefScene {
  /** Called after each picture: labels follow the model. */
  onDraw: (() => void) | null = null;
  /** Called while day turns into night and back, with the colors of that moment. */
  onLook: ((look: Look) => void) | null = null;

  private readonly gl: WebGL2RenderingContext;
  private readonly parallel: { COMPLETION_STATUS_KHR: number } | null;
  private readonly programs: Record<'sea' | 'edge' | 'land' | 'shadow' | 'light' | 'column', Program>;
  private linked = false;
  private readonly texture: WebGLTexture;
  private readonly textureSize: [number, number];
  private readonly buffers: WebGLBuffer[] = [];
  private readonly empty: WebGLVertexArrayObject;
  private readonly coarse: Mesh;
  private readonly fine: Mesh;
  private readonly columns: Mesh;
  private readonly flat: WebGLVertexArrayObject;
  private readonly centerBuffer: WebGLBuffer;
  private readonly heightBuffer: WebGLBuffer;
  private readonly elevations: ((x: number, y: number) => number) | null;

  private x = new Float32Array(0);
  private y = new Float32Array(0);
  private foot = new Float32Array(0);
  private radius = 0.05;
  /** From, to and delay of each column (see the shader). */
  private heights = new Float32Array(0);
  private changedAt = -1e9;
  private settledAt = -1e9;

  private width = 1;
  private height = 1;
  private frame: Frame = { x: 0, y: 0, width: 1, height: 1 };
  private quality = 1;
  private matrix: Mat4 = new Float32Array(16);

  private pose: Pose = { azimuth: 0, pitch: 45 };
  private at: Pose;
  private turn = 0;
  private tilt = 0;
  private spin = 0;
  private dragging = false;
  private swayTime = 0;

  private night: number;
  private nightTarget: number;
  private look: Look;

  private hover = -1;
  private hoverMix = 0;

  private running = false;
  private request = 0;
  private last = 0;
  private skipped = false;
  private pace: number[] = [];
  /** No motion of its own: the viewer asked for less, or the computer cannot keep up. */
  private still: boolean;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    ground: ImageBitmap,
    options: { still: boolean; night: boolean; detail: number; pose: Pose },
  ) {
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, stencil: true, premultipliedAlpha: true });
    if (!gl) throw new Error('3D model: this browser has no WebGL 2');
    this.gl = gl;
    this.still = options.still;
    this.pose = options.pose;
    // The camera arrives from the side while the columns grow.
    this.at = options.still ? { ...options.pose } : { azimuth: options.pose.azimuth - 26, pitch: options.pose.pitch + 14 };
    this.night = options.night ? 1 : 0;
    this.nightTarget = this.night;
    this.look = lookBetween(this.night);

    this.parallel = gl.getExtension('KHR_parallel_shader_compile');
    this.programs = {
      sea: new Program(gl, glsl.SEA_VS, glsl.SEA_FS),
      edge: new Program(gl, glsl.EDGE_VS, glsl.EDGE_FS),
      land: new Program(gl, glsl.LAND_VS, glsl.LAND_FS),
      shadow: new Program(gl, glsl.SHADOW_VS, glsl.SHADOW_FS),
      light: new Program(gl, glsl.LIGHT_VS, glsl.LIGHT_FS),
      column: new Program(gl, glsl.COLUMN_VS, glsl.COLUMN_FS),
    };

    this.texture = gl.createTexture();
    this.textureSize = [ground.width, ground.height];
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, ground);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const anisotropic = gl.getExtension('EXT_texture_filter_anisotropic');
    if (anisotropic) gl.texParameterf(gl.TEXTURE_2D, anisotropic.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    this.elevations = readElevations(ground);

    this.empty = gl.createVertexArray();
    this.coarse = this.mesh(landMesh(1));
    this.fine = this.mesh(landMesh(options.detail));
    this.centerBuffer = this.buffer(gl.ARRAY_BUFFER, null);
    this.heightBuffer = this.buffer(gl.ARRAY_BUFFER, null);
    const corners = hexagon();
    this.columns = { vao: gl.createVertexArray(), count: corners.length / 6 };
    gl.bindVertexArray(this.columns.vao);
    this.buffer(gl.ARRAY_BUFFER, corners);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    this.perColumn();
    // Shadows and light: four corners made by the shader for each column.
    this.flat = gl.createVertexArray();
    gl.bindVertexArray(this.flat);
    this.perColumn();
    gl.bindVertexArray(null);
  }

  private buffer(target: number, data: AllowSharedBufferSource | null): WebGLBuffer {
    const { gl } = this;
    const buffer = gl.createBuffer();
    gl.bindBuffer(target, buffer);
    if (data) gl.bufferData(target, data, gl.STATIC_DRAW);
    this.buffers.push(buffer);
    return buffer;
  }

  private mesh({ points, corners }: { points: Float32Array<ArrayBuffer>; corners: Uint16Array<ArrayBuffer> }): Mesh {
    const { gl } = this;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    this.buffer(gl.ARRAY_BUFFER, points);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.buffer(gl.ELEMENT_ARRAY_BUFFER, corners);
    gl.bindVertexArray(null);
    return { vao, count: corners.length };
  }

  private perColumn(): void {
    const { gl } = this;
    const attribute = (location: number, buffer: WebGLBuffer, size: number) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
      gl.vertexAttribDivisor(location, 1);
    };
    attribute(2, this.centerBuffer, 2);
    attribute(3, this.heightBuffer, 3);
  }

  // ------------------------------------------------------------------ what is shown

  /** Centers of the cells (world units) and the width of a cell. */
  setCells(x: Float32Array<ArrayBuffer>, y: Float32Array<ArrayBuffer>, width: number): void {
    const { gl } = this;
    this.x = x;
    this.y = y;
    // Narrower than the cell: the land shows between the columns.
    this.radius = (width / Math.sqrt(3)) * 0.66;
    this.foot = x.map((at, i) => this.elevations?.(at, y[i]) ?? SLAB);
    this.heights = new Float32Array(x.length * 3);
    const centers = new Float32Array(x.length * 2);
    x.forEach((at, i) => {
      centers[i * 2] = at;
      centers[i * 2 + 1] = y[i];
    });
    gl.bindBuffer(gl.ARRAY_BUFFER, this.centerBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, centers, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.heightBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.heights, gl.DYNAMIC_DRAW);
    this.hover = -1;
    this.wake();
  }

  /** New heights, as shares of the tallest column. The change runs over the country from the given place. */
  setHeights(levels: ArrayLike<number>, from: [number, number]): void {
    const { gl } = this;
    const now = performance.now();
    let latest = 0;
    for (let i = 0; i < this.x.length; i += 1) {
      const current = this.heightOf(i, now);
      const delay = this.still ? 0 : Math.hypot(this.x[i] - from[0], this.y[i] - from[1]) * 0.055;
      latest = Math.max(latest, delay);
      this.heights[i * 3] = current;
      this.heights[i * 3 + 1] = levels[i] * TALLEST;
      this.heights[i * 3 + 2] = delay;
    }
    this.changedAt = this.still ? -1e9 : now;
    this.settledAt = this.changedAt + (latest + GROW) * 1000;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.heightBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.heights);
    this.wake();
  }

  private heightOf(i: number, now: number): number {
    const t = clamp(((now - this.changedAt) / 1000 - this.heights[i * 3 + 2]) / GROW, 0, 1);
    return mix(this.heights[i * 3], this.heights[i * 3 + 1], 1 - (1 - t) ** 4);
  }

  setNight(night: boolean): void {
    this.nightTarget = night ? 1 : 0;
    if (this.still) this.night = this.nightTarget;
    // Also without a change: the page behind must have the color the model has at this moment.
    this.applyLook();
    this.wake();
  }

  setPose(pose: Pose): void {
    this.pose = pose;
    if (this.still) this.at = { azimuth: pose.azimuth + this.turn, pitch: pose.pitch + this.tilt };
    this.wake();
  }

  setHover(index: number): void {
    if (index === this.hover) return;
    this.hoverMix = 0;
    this.hover = index;
    this.wake();
  }

  /** Size of the canvas on the page and the part of it the model should fill. */
  resize(width: number, height: number, frame: Frame): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.frame = frame;
    const ratio = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(3.4e6 / (this.width * this.height))) * this.quality;
    const w = Math.round(this.width * ratio);
    const h = Math.round(this.height * ratio);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    // Resizing empties the canvas: fill it again before the browser shows it.
    this.draw();
    this.wake();
  }

  // ------------------------------------------------------------------ turning it by hand

  grab(): void {
    this.dragging = true;
    this.spin = 0;
    this.wake();
  }

  /** Moves by the pointer's distance in CSS pixels. */
  drag(dx: number, dy: number): void {
    const degrees = -dx * 0.28;
    this.turn += degrees;
    this.spin = this.spin * 0.6 + degrees * 0.4;
    this.tilt = clamp(this.tilt + dy * 0.16, 24 - this.pose.pitch, 80 - this.pose.pitch);
    this.wake();
  }

  release(): void {
    this.dragging = false;
    if (this.still) this.spin = 0;
    this.wake();
  }

  /** Turns back to how the page shows it, the shortest way round. */
  resetTurn(): void {
    this.spin = 0;
    const turned = ((((this.turn + 180) % 360) + 360) % 360) - 180;
    this.at.azimuth += turned - this.turn;
    this.turn = 0;
    this.tilt = 0;
    this.wake();
  }

  get isTurned(): boolean {
    return Math.abs(this.turn) > 3 || Math.abs(this.tilt) > 3;
  }

  // ------------------------------------------------------------------ places on the screen

  /** CSS pixel of a point of the model, and its distance from the viewer. */
  project(x: number, y: number, z: number): [number, number, number] {
    const m = this.matrix;
    const w = m[3] * x + m[7] * y + m[11] * z + m[15];
    return [
      ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w / 2 + 0.5) * this.width,
      (0.5 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w / 2) * this.height,
      w,
    ];
  }

  /** CSS pixel of the top of a column. */
  topOf(i: number): [number, number, number] {
    return this.project(this.x[i], this.y[i], this.foot[i] + this.heightOf(i, performance.now()));
  }

  footOf(i: number): [number, number, number] {
    return this.project(this.x[i], this.y[i], this.foot[i]);
  }

  /** The column under a point of the canvas, or the nearest one within reach; -1 for none. */
  pick(px: number, py: number, reach: number): number {
    const now = performance.now();
    let best = -1;
    let bestDepth = Infinity;
    let bestGap = reach;
    for (let i = 0; i < this.x.length; i += 1) {
      const h = this.heightOf(i, now);
      if (h < 0.004) continue;
      const [ax, ay, depth] = this.project(this.x[i], this.y[i], this.foot[i]);
      if (Math.abs(ax - px) > 60) continue;
      const [bx, by] = this.project(this.x[i], this.y[i], this.foot[i] + h);
      const along = clamp(((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1), 0, 1);
      const gap = Math.hypot(px - mix(ax, bx, along), py - mix(ay, by, along)) - (this.radius * FOCAL * this.height) / depth / 2;
      if (gap <= 0) {
        if (depth >= bestDepth) continue;
        best = i;
        bestDepth = depth;
        bestGap = 0;
      } else if (gap < bestGap) {
        best = i;
        bestGap = gap;
      }
    }
    return best;
  }

  // ------------------------------------------------------------------ drawing

  start(): void {
    if (this.running) return;
    this.running = true;
    this.pace = [];
    this.wake();
  }

  stop(): void {
    this.running = false;
    if (this.request) cancelAnimationFrame(this.request);
    this.request = 0;
  }

  private wake(): void {
    if (!this.running || this.request) return;
    this.last = 0;
    this.request = requestAnimationFrame(this.tick);
  }

  private isReady(): boolean {
    if (this.linked) return true;
    const programs = Object.values(this.programs);
    if (!programs.every((p) => p.isCompiled(this.parallel))) return false;
    programs.forEach((p) => p.link());
    this.linked = true;
    return true;
  }

  private readonly tick = (now: number): void => {
    this.request = 0;
    if (!this.running || this.gl.isContextLost()) return;
    const next = () => {
      this.request = requestAnimationFrame(this.tick);
    };
    if (!this.isReady()) return next();
    const busy = this.isChanging(now);
    // Only swaying: every other picture is enough.
    if (!busy && this.last && !this.skipped) {
      this.skipped = true;
      return next();
    }
    this.skipped = false;
    const step = this.last ? Math.min(100, now - this.last) : 16;
    if (busy && this.last) this.watchPace(step);
    this.last = now;
    this.advance(step / 1000);
    this.draw();
    if (busy || !this.still) next();
  };

  private isChanging(now: number): boolean {
    return (
      this.dragging ||
      Math.abs(this.spin) > 0.02 ||
      now < this.settledAt ||
      this.night !== this.nightTarget ||
      (this.hover >= 0 && this.hoverMix < 1) ||
      Math.abs(this.at.azimuth - this.pose.azimuth - this.turn) > 0.3 ||
      Math.abs(this.at.pitch - this.pose.pitch - this.tilt) > 0.15
    );
  }

  /** Draws fewer pixels where the pictures come too slowly, and stops swaying where even that does not help. */
  private watchPace(step: number): void {
    this.pace.push(step);
    if (this.pace.length < 24) return;
    const middle = [...this.pace].sort((a, b) => a - b)[12];
    this.pace = [];
    if (middle < 30) return;
    if (this.quality > 0.5) {
      this.quality *= 0.72;
      this.resize(this.width, this.height, this.frame);
    } else if (middle > 55) this.still = true;
  }

  private advance(dt: number): void {
    if (!this.dragging) {
      this.turn += this.spin * dt * 60;
      this.spin *= Math.exp(-dt * 3.4);
      // It holds still under the pointer.
      if (this.hover < 0) this.swayTime += dt;
    }
    // The hand leads directly; the page's own changes of view arrive gently.
    const byHand = this.dragging || Math.abs(this.spin) > 0.02;
    const follow = 1 - Math.exp(-dt * (byHand ? 18 : 3.2));
    this.at.azimuth = mix(this.at.azimuth, this.pose.azimuth + this.turn, follow);
    this.at.pitch = mix(this.at.pitch, this.pose.pitch + this.tilt, follow);
    if (this.hover >= 0) this.hoverMix = Math.min(1, this.hoverMix + dt * 9);
    if (this.night !== this.nightTarget) {
      const move = dt / 0.9;
      this.night = this.nightTarget > this.night ? Math.min(this.nightTarget, this.night + move) : Math.max(this.nightTarget, this.night - move);
      this.applyLook();
    }
  }

  private applyLook(): void {
    const t = this.night;
    this.look = lookBetween(t * t * (3 - 2 * t));
    this.onLook?.(this.look);
  }

  /** Places the camera so that the whole country fills the frame, from wherever it is seen. */
  private placeCamera(): { distance: number; azimuth: number } {
    const sway = this.still ? 0 : Math.sin(this.swayTime * 0.22) * 7;
    const azimuth = ((this.at.azimuth + sway) * Math.PI) / 180;
    const pitch = (this.at.pitch * Math.PI) / 180;
    const back: Vec3 = [Math.sin(azimuth) * Math.cos(pitch), -Math.cos(azimuth) * Math.cos(pitch), Math.sin(pitch)];
    const right = normalize(cross([0, 0, 1], back));
    const up = cross(back, right);
    const points = OUTLINE.map((p) => {
      const d: Vec3 = [p[0] - TARGET[0], p[1] - TARGET[1], p[2] - TARGET[2]];
      return [dot(d, right), dot(d, up), dot(d, back)];
    });
    // In halves of the canvas height.
    const fitWidth = (this.frame.width / this.height) * 2;
    const fitHeight = (this.frame.height / this.height) * 2;
    const box = (distance: number) => {
      let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
      for (const [a, b, c] of points) {
        const s = FOCAL / (distance - c);
        x0 = Math.min(x0, a * s);
        x1 = Math.max(x1, a * s);
        y0 = Math.min(y0, b * s);
        y1 = Math.max(y1, b * s);
      }
      return { x0, x1, y0, y1 };
    };
    let near = 12;
    let distance = 600;
    for (let i = 0; i < 22; i += 1) {
      const middle = (near + distance) / 2;
      const b = box(middle);
      if (b.x1 - b.x0 <= fitWidth && b.y1 - b.y0 <= fitHeight) distance = middle;
      else near = middle;
    }
    const b = box(distance);
    const aspect = this.width / this.height;
    const shiftX = ((this.frame.x + this.frame.width / 2) / this.width) * 2 - 1 - (b.x0 + b.x1) / 2 / aspect;
    const shiftY = 1 - ((this.frame.y + this.frame.height / 2) / this.height) * 2 - (b.y0 + b.y1) / 2;
    this.matrix = multiply(perspective(FOCAL, aspect, distance * 0.35, distance * 2.4, shiftX, shiftY), viewFrom(TARGET, right, up, back, distance));
    return { distance, azimuth };
  }

  private draw(): void {
    const { gl, look } = this;
    if (gl.isContextLost() || !this.isReady()) return;
    const { distance, azimuth } = this.placeCamera();

    // The lamp stands still while the model turns under it.
    const [sx, sy, sz] = look.sun;
    const sun = normalize([sx * Math.cos(azimuth) - sy * Math.sin(azimuth), sx * Math.sin(azimuth) + sy * Math.cos(azimuth), sz]);
    const uniforms: Record<string, Uniform> = {
      uGround: 0,
      uTexel: [1 / this.textureSize[0], 1 / this.textureSize[1]],
      uBounds: [WEST, SOUTH, EAST, NORTH],
      uCoast: [extent.coast, extent.shore],
      uGamma: extent.gamma,
      uSlab: SLAB,
      uRelief: RELIEF,
      uCamera: this.matrix,
      uSky: look.sky,
      uFog: [distance * 1.02, distance * 1.62],
      uSun: sun,
      uSunFlat: [-sun[0] / sun[2], -sun[1] / sun[2]],
      uLine: look.line,
      uShadow: look.shadow,
      uShadowInk: look.shadowInk,
      uSeaInk: look.seaInk,
      uSeaKm: extent.seaKm,
      uGrid: toWorld(120, 10),
      uLonScale: ORIGIN.lonScale,
      uEdgeLow: look.edgeLow,
      uEdgeHigh: look.edgeHigh,
      uLayers: EDGE_LAYERS,
      uLand: look.land,
      uLandHigh: look.landHigh,
      uLandShade: look.landShade,
      uRim: look.rim,
      uRimInk: look.rimInk,
      uTime: Math.min(1e4, (performance.now() - this.changedAt) / 1000),
      uGrow: GROW,
      uRadius: this.radius,
      uTallest: TALLEST,
      uRamp: look.ramp.flat(),
      uHot: look.hot,
      uLight: look.light,
      uGlow: look.glow,
      uGlowColor: look.glowColor,
      uHover: this.hover,
      uHoverMix: this.hoverMix,
    };

    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(this.empty);
    this.programs.sea.use(uniforms);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    this.drawShadows(uniforms, 1);

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.bindVertexArray(this.coarse.vao);
    this.programs.edge.use(uniforms);
    gl.drawElementsInstanced(gl.TRIANGLES, this.coarse.count, gl.UNSIGNED_SHORT, 0, EDGE_LAYERS);

    gl.bindVertexArray(this.fine.vao);
    this.programs.land.use(uniforms);
    gl.drawElements(gl.TRIANGLES, this.fine.count, gl.UNSIGNED_SHORT, 0);
    this.drawShadows(uniforms, 0);

    if (look.glow > 0.01 && this.x.length) {
      gl.depthMask(false);
      gl.blendEquation(gl.MAX);
      gl.bindVertexArray(this.flat);
      this.programs.light.use(uniforms);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.x.length);
      gl.blendEquation(gl.FUNC_ADD);
      gl.depthMask(true);
    }

    if (this.x.length) {
      gl.disable(gl.BLEND);
      gl.bindVertexArray(this.columns.vao);
      this.programs.column.use(uniforms);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, this.columns.count, this.x.length);
    }
    gl.bindVertexArray(null);
    this.onDraw?.();
  }

  /** Each spot is darkened once, however many shadows fall on it: the stencil remembers where one has. */
  private drawShadows(uniforms: Record<string, Uniform>, onSea: 0 | 1): void {
    const { gl } = this;
    if (this.look.shadowInk < 0.01 || !this.x.length) return;
    gl.clear(gl.STENCIL_BUFFER_BIT);
    gl.enable(gl.STENCIL_TEST);
    gl.stencilFunc(gl.EQUAL, 0, 0xff);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR);
    gl.depthMask(false);
    gl.bindVertexArray(this.flat);
    this.programs.shadow.use({ ...uniforms, uOnSea: onSea });
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.x.length);
    gl.depthMask(true);
    gl.disable(gl.STENCIL_TEST);
  }

  dispose(): void {
    this.stop();
    this.onDraw = null;
    this.onLook = null;
    const { gl } = this;
    Object.values(this.programs).forEach((p) => p.dispose());
    this.buffers.forEach((b) => gl.deleteBuffer(b));
    [this.empty, this.coarse.vao, this.fine.vao, this.columns.vao, this.flat].forEach((v) => gl.deleteVertexArray(v));
    gl.deleteTexture(this.texture);
  }
}

/**
 * The height of the ground at a place, read from the same image the shader uses, so that labels and the pointer meet the
 * columns where they are drawn. Null where the browser gives scripts no true pixels (a privacy setting).
 */
function readElevations(ground: ImageBitmap): ((x: number, y: number) => number) | null {
  const w = Math.round(ground.width / 2);
  const h = Math.round(ground.height / 2);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(ground, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  const value = (x: number, y: number) => {
    const px = clamp(Math.floor(((x - WEST) / (EAST - WEST)) * w), 0, w - 1);
    const py = clamp(Math.floor(((NORTH - y) / (NORTH - SOUTH)) * h), 0, h - 1);
    return data[(py * w + px) * 4] / 255;
  };
  // Open sea, and the middle of Luzon.
  if (value(...toWorld(126.9, 20.5)) > 0.05 || value(...toWorld(120.9, 15.6)) < extent.coast) return null;
  const { coast, shore, gamma } = extent;
  return (x, y) => {
    const v = value(x, y);
    return v < coast * 0.66 ? 0 : SLAB + clamp((v - coast - shore) / (1 - coast - shore), 0, 1) ** (1 / gamma) * RELIEF;
  };
}
