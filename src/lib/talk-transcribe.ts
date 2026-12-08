/**
 * 받아쓰기 logprobs → 확신이 낮았던 글자 위치.
 * 토큰이 한자 한 글자를 여러 바이트로 나눠 갖기도 해서, 바이트를 UTF-8 글자 단위로 다시 묶고
 * 글자마다 그 글자를 이룬 토큰들 중 가장 낮은 확률을 쓴다. 결과는 받아쓴 글자의 코드포인트 위치.
 */

export interface TokenLogprob {
  token: string;
  logprob: number;
  bytes?: number[];
}

/** 이 확률보다 낮으면 "또렷하게 들리지 않은 글자" */
const UNCLEAR_P = 0.5;

function utf8Length(lead: number) {
  if (lead < 0x80) return 1;
  if (lead >> 5 === 0b110) return 2;
  if (lead >> 4 === 0b1110) return 3;
  if (lead >> 3 === 0b11110) return 4;
  return 1;
}

export function unclearChars(text: string, logprobs: TokenLogprob[] | undefined | null): number[] {
  if (!logprobs?.length) return [];
  const enc = new TextEncoder();
  const dec = new TextDecoder();

  // 바이트마다 그 바이트를 낸 토큰의 logprob
  const bytes: { b: number; lp: number }[] = [];
  for (const t of logprobs) {
    for (const b of t.bytes ?? enc.encode(t.token)) bytes.push({ b, lp: t.logprob });
  }

  // UTF-8 글자로 다시 묶기
  const chars: { ch: string; lp: number }[] = [];
  for (let i = 0; i < bytes.length; ) {
    const n = utf8Length(bytes[i].b);
    const group = bytes.slice(i, i + n);
    chars.push({ ch: dec.decode(new Uint8Array(group.map((g) => g.b))), lp: Math.min(...group.map((g) => g.lp)) });
    i += n;
  }

  // 받아쓴 글자와 앞에서부터 맞춘다 (앞뒤 공백 등 어긋나는 글자는 건너뛴다)
  const out: number[] = [];
  const target = [...text];
  let k = 0;
  for (let i = 0; i < target.length; i++) {
    let j = k;
    while (j < chars.length && chars[j].ch !== target[i]) j++;
    if (j >= chars.length) continue;
    k = j + 1;
    if (/\p{Script=Han}/u.test(target[i]) && Math.exp(chars[j].lp) < UNCLEAR_P) out.push(i);
  }
  return out;
}
