/**
 * Browser-only isolated sandbox for AlphaCode variants.
 * Runs generated JavaScript inside a hidden <iframe sandbox="allow-scripts">
 * WITHOUT allow-same-origin, with a strict Content-Security-Policy blocking
 * all network access and a hard timeout that removes the iframe.
 */

export interface SandboxTestCase {
  input: unknown;
  expected: unknown;
}

export interface SandboxTestDetail {
  input: unknown;
  expected: unknown;
  actual?: unknown;
  passed: boolean;
  error?: string;
}

export interface SandboxVariantOutcome {
  passedAll: boolean;
  passedCount: number;
  totalTests: number;
  timedOut?: boolean;
  testDetails: SandboxTestDetail[];
}

export const ALPHACODE_SANDBOX_ATTR = "allow-scripts";
export const ALPHACODE_SANDBOX_CSP =
  "default-src 'none'; script-src 'unsafe-inline'; connect-src 'none'; img-src 'none'; style-src 'none'; font-src 'none'; media-src 'none'; object-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none';";

export function buildAlphaCodeSandboxHtml(code: string, testCases: SandboxTestCase[], nonce: string): string {
  const safeCodeJson = JSON.stringify(code);
  const safeTestsJson = JSON.stringify(testCases);
  const safeNonceJson = JSON.stringify(nonce);

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="${ALPHACODE_SANDBOX_CSP}" />
</head>
<body>
<script>
"use strict";
(function () {
  var nonce = ${safeNonceJson};
  var code = ${safeCodeJson};
  var tests = ${safeTestsJson};
  var details = [];
  var passedCount = 0;

  try {
    var runner = new Function(code + "\\nif (typeof solve !== 'function') { throw new Error('Lipsește funcția solve(input).'); } return solve;");
    var solveFn = runner();

    for (var i = 0; i < tests.length; i++) {
      var tc = tests[i];
      try {
        var clonedInput = tc.input === undefined ? undefined : JSON.parse(JSON.stringify(tc.input));
        var actual = solveFn(clonedInput);
        var passed = JSON.stringify(actual) === JSON.stringify(tc.expected);
        if (passed) passedCount++;
        details.push({
          input: tc.input,
          expected: tc.expected,
          actual: actual === undefined ? null : JSON.parse(JSON.stringify(actual)),
          passed: passed
        });
      } catch (err) {
        details.push({
          input: tc.input,
          expected: tc.expected,
          passed: false,
          error: err && err.message ? String(err.message) : "Eroare la execuție în browser."
        });
      }
    }
  } catch (err) {
    var msg = err && err.message ? String(err.message) : "Eroare de compilare/execuție.";
    details = tests.map(function (tc) {
      return { input: tc.input, expected: tc.expected, passed: false, error: msg };
    });
  }

  parent.postMessage({
    type: "ap-alphacode-result",
    nonce: nonce,
    passedCount: passedCount,
    totalTests: tests.length,
    passedAll: tests.length > 0 && passedCount === tests.length,
    testDetails: details
  }, "*");
})();
</script>
</body>
</html>`;
}

export function runAlphaCodeVariantInBrowserSandbox(
  code: string,
  testCases: SandboxTestCase[],
  timeoutMs = 1500
): Promise<SandboxVariantOutcome> {
  if (typeof document === "undefined" || typeof window === "undefined") {
    return Promise.resolve({
      passedAll: false,
      passedCount: 0,
      totalTests: testCases.length,
      testDetails: testCases.map((tc) => ({
        input: tc.input,
        expected: tc.expected,
        passed: false,
        error: "Sandbox-ul AlphaCode rulează exclusiv în browser.",
      })),
    });
  }

  return new Promise<SandboxVariantOutcome>((resolve) => {
    const nonce = `ac-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const iframe = document.createElement("iframe");
    iframe.setAttribute("sandbox", ALPHACODE_SANDBOX_ATTR);
    iframe.setAttribute("title", "AlphaCode sandbox izolat");
    iframe.setAttribute("aria-hidden", "true");
    iframe.style.display = "none";
    iframe.srcdoc = buildAlphaCodeSandboxHtml(code, testCases, nonce);

    let finished = false;
    const cleanup = () => {
      if (finished) return;
      finished = true;
      window.clearTimeout(timer);
      window.removeEventListener("message", onMessage);
      iframe.remove();
    };

    const onMessage = (event: MessageEvent) => {
      if (event.source !== iframe.contentWindow) return;
      const data = event.data;
      if (!data || data.type !== "ap-alphacode-result" || data.nonce !== nonce) return;
      cleanup();
      resolve({
        passedAll: Boolean(data.passedAll),
        passedCount: Number(data.passedCount || 0),
        totalTests: Number(data.totalTests || testCases.length),
        testDetails: Array.isArray(data.testDetails) ? data.testDetails : [],
      });
    };

    const timer = window.setTimeout(() => {
      cleanup();
      resolve({
        passedAll: false,
        passedCount: 0,
        totalTests: testCases.length,
        timedOut: true,
        testDetails: testCases.map((tc) => ({
          input: tc.input,
          expected: tc.expected,
          passed: false,
          error: `Timeout depășit (${timeoutMs} ms) — execuția a fost oprită.`,
        })),
      });
    }, timeoutMs);

    window.addEventListener("message", onMessage);
    document.body.appendChild(iframe);
  });
}
