import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

export function requestFromNode(origin, incoming) {
  const { method, headers, url } = incoming;
  return new Request(origin + url, {
    method, headers,
    ...(method !== 'GET' && method !== 'HEAD' ? { body: Readable.toWeb(incoming), duplex: 'half' } : {}),
  });
}

export async function sendResponse(response, outgoing) {
  outgoing.statusCode = response.status;
  for (const [name, value] of response.headers) if (name !== 'set-cookie') outgoing.setHeader(name, value);
  if (response.headers.has('set-cookie')) outgoing.setHeader('Set-Cookie', response.headers.getSetCookie());
  if (response.body) await pipeline(Readable.fromWeb(response.body), outgoing);
  else outgoing.end();
}
