'use client';

import { useState } from 'react';
import { unstable_serialize, useSWRConfig } from 'swr';
import { ApiError, errorMessage, UnreachableError } from '@/lib/api';
import { Button } from './button';
import { Alert } from './feedback';

/** Says what could not be loaded. "Try again" asks once more for everything on the page that failed. */
export function LoadProblem({ error, className }: { error: Error; className?: string }) {
  const { cache, mutate } = useSWRConfig();
  const [trying, setTrying] = useState(false);
  const status = error instanceof ApiError ? error.status : 0;
  // The administrators closed the public portal (Settings > Public portal).
  const closed = status === 503 && !(error instanceof UnreachableError);
  // It does not exist, or is not for this visitor: asking again changes nothing.
  const final = closed || (status >= 400 && status < 500 && status !== 429);
  const message = errorMessage(error);

  const tryAgain = async () => {
    setTrying(true);
    await mutate((key) => Boolean(cache.get(unstable_serialize(key))?.error)).catch(() => undefined);
    setTrying(false);
  };
  return (
    <Alert tone={final ? 'warning' : 'danger'} className={className}>
      <p>{/[.!?]$/.test(message) ? message : `${message}.`}</p>
      {final ? null : (
        <Button size="sm" variant="secondary" loading={trying} onClick={tryAgain} className="mt-2.5 pointer-coarse:h-10">
          Try again
        </Button>
      )}
    </Alert>
  );
}
