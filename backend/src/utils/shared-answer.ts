import type { Response } from 'express';

const DAY = 86_400;

/**
 * Marks an answer that is the same for everyone (published data of the public portal), so that a browser and the CDN in
 * front of the website may reuse it for `seconds`. The CDN also answers from its copy for up to a day after that while
 * it fetches a fresh one: the portal then opens at once even when this server has to wake up first. Call it when the
 * answer is ready, so that errors are never kept. Never for anything that depends on who is signed in.
 */
export function sharedAnswer(res: Response, seconds = 60): void {
  res.setHeader('Cache-Control', `public, max-age=${seconds}, stale-while-revalidate=${10 * seconds}`);
  res.setHeader('CDN-Cache-Control', `public, max-age=${seconds}, stale-while-revalidate=${DAY}`); // the CDN reads this one
}
