export function wordErrorRate(

  reference: string,

  hypothesis: string

): number | null {

  const normalize = (text: string) => text

    .normalize("NFC")

    .toLocaleLowerCase("ro")

    .replace(/[^\p{L}\p{N}\s]/gu, " ")

    .trim()

    .split(/\s+/)

    .filter(Boolean);

  const expected = normalize(reference);

  const actual = normalize(hypothesis);

  if (!expected.length) return null;

  let previous = new Uint32Array(

    actual.length + 1

  );

  for (let j = 0; j <= actual.length; j++) {

    previous[j] = j;

  }

  for (let i = 1; i <= expected.length; i++) {

    const current = new Uint32Array(

      actual.length + 1

    );

    current[0] = i;

    for (let j = 1; j <= actual.length; j++) {

      current[j] = Math.min(

        previous[j] + 1,

        current[j - 1] + 1,

        previous[j - 1] +

        (
          expected[i - 1] === actual[j - 1]
            ? 0
            : 1
        )

      );

    }

    previous = current;

  }

  return previous[actual.length] /

    expected.length;

}
