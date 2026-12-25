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
  "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; worker-src blob:;";

function safeScriptJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

export function buildAlphaCodeSandboxHtml(
  code: string,
  testCases: SandboxTestCase[],
  nonce: string,
  timeoutMs = 1500
): string {
  const safeCodeJson = safeScriptJson(code);
  const safeTestsJson = safeScriptJson(testCases);
  const safeNonceJson = safeScriptJson(nonce);
  const safeTimeoutMs = Number.isFinite(timeoutMs) && timeoutMs > 0 ? Math.min(Math.round(timeoutMs), 10_000) : 1500;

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
  var timeoutMs = ${safeTimeoutMs};
  var done = false;
  var worker = null;
  var workerUrl = null;
  var timer = null;

  function buildErrorDetails(msg) {
    return tests.map(function (tc) {
      return { input: tc.input, expected: tc.expected, passed: false, error: msg };
    });
  }

  function finish(payload) {
    if (done) return;
    done = true;
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    if (worker) {
      try { worker.terminate(); } catch (e) {}
      worker = null;
    }
    if (workerUrl) {
      try { URL.revokeObjectURL(workerUrl); } catch (e) {}
      workerUrl = null;
    }
    parent.postMessage({
      type: "ap-alphacode-result",
      nonce: nonce,
      passedCount: Number(payload.passedCount || 0),
      totalTests: Number(payload.totalTests || tests.length),
      passedAll: Boolean(payload.passedAll),
      timedOut: Boolean(payload.timedOut),
      testDetails: Array.isArray(payload.testDetails) ? payload.testDetails : []
    }, "*");
  }

  function workerMain() {
    "use strict";
    self.onmessage = function (evt) {
      var data = evt && evt.data ? evt.data : {};
      var userCode = String(data.code || "");
      var cases = Array.isArray(data.tests) ? data.tests : [];
      var details = [];
      var passedCount = 0;
      try {
        var runner = new Function(
          userCode +
            "\\nif (typeof solve !== 'function') { throw new Error('Lipsește funcția solve(input).'); } return solve;"
        );
        var solveFn = runner();
        for (var i = 0; i < cases.length; i++) {
          var tc = cases[i];
          try {
            var clonedInput = tc.input === undefined ? undefined : JSON.parse(JSON.stringify(tc.input));
            var actual = solveFn(clonedInput);
            var passed = JSON.stringify(actual) === JSON.stringify(tc.expected);
            if (passed) passedCount++;
            var safeActual = null;
            if (actual !== undefined) {
              try {
                safeActual = JSON.parse(JSON.stringify(actual));
              } catch (se) {
                safeActual = String(actual);
              }
            }
            details.push({ input: tc.input, expected: tc.expected, actual: safeActual, passed: passed });
          } catch (err) {
            details.push({
              input: tc.input,
              expected: tc.expected,
              passed: false,
              error: err && err.message ? String(err.message) : "Eroare la execuție în Worker.",
            });
          }
        }
      } catch (err) {
        var msg = err && err.message ? String(err.message) : "Eroare de compilare/execuție.";
        details = cases.map(function (tc) {
          return { input: tc.input, expected: tc.expected, passed: false, error: msg };
        });
      }
      self.postMessage({
        passedCount: passedCount,
        totalTests: cases.length,
        passedAll: cases.length > 0 && passedCount === cases.length,
        testDetails: details,
      });
    };
  }

  var workerSource = "(" + workerMain.toString() + ")();";

  try {
    var blob = new Blob([workerSource], { type: "application/javascript" });
    workerUrl = URL.createObjectURL(blob);
    worker = new Worker(workerUrl);
  } catch (err) {
    finish({
      passedCount: 0,
      totalTests: tests.length,
      passedAll: false,
      testDetails: buildErrorDetails(err && err.message ? String(err.message) : "Nu s-a putut porni Web Worker-ul izolat.")
    });
    return;
  }

  timer = setTimeout(function () {
    finish({
      passedCount: 0,
      totalTests: tests.length,
      passedAll: false,
      timedOut: true,
      testDetails: buildErrorDetails("Timeout depășit (" + timeoutMs + " ms) — Web Worker-ul a fost oprit cu terminate().")
    });
  }, timeoutMs);

  worker.onmessage = function (event) {
    finish(event && event.data ? event.data : {});
  };

  worker.onerror = function (event) {
    var msg = event && event.message ? String(event.message) : "Eroare în Web Worker-ul izolat.";
    finish({
      passedCount: 0,
      totalTests: tests.length,
      passedAll: false,
      testDetails: buildErrorDetails(msg)
    });
  };

  worker.postMessage({ code: code, tests: tests });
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
    iframe.srcdoc = buildAlphaCodeSandboxHtml(code, testCases, nonce, timeoutMs);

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
        timedOut: Boolean(data.timedOut),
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
    }, timeoutMs + 200);

    window.addEventListener("message", onMessage);
    document.body.appendChild(iframe);
  });
}
