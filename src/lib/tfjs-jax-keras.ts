import * as tf from "@tensorflow/tfjs";

export type JaxFunctionType = "quadratic" | "cubic" | "sine" | "exponential" | "sigmoid";

export interface JaxGradResult {
  fnType: JaxFunctionType;
  label: string;
  x: number;
  fx: number;
  gradient: number;
  finiteDiffCheck: number;
  descentSteps: Array<{ step: number; x: number; fx: number; grad: number }>;
  optimizedX: number;
  optimizedFx: number;
}

export interface DataPointXY {
  x: number;
  y: number;
}

export interface KerasTrainingResult {
  epochs: number;
  learningRate: number;
  samplesCount: number;
  lossHistory: Array<{ epoch: number; loss: number }>;
  initialLoss: number;
  finalLoss: number;
  predictX: number;
  predictedY: number;
  backend: string;
}

function buildJaxFn(
  fnType: JaxFunctionType,
  a = 1,
  b = 0,
  c = 0
): { label: string; fn: (t: tf.Tensor) => tf.Tensor; scalar: (x: number) => number } {
  switch (fnType) {
    case "cubic":
      return {
        label: `f(x) = ${a}x³ + ${b}x² + ${c}x`,
        fn: (t) => t.pow(3).mul(a).add(t.square().mul(b)).add(t.mul(c)),
        scalar: (x) => a * x * x * x + b * x * x + c * x,
      };
    case "sine":
      return {
        label: `f(x) = ${a}·sin(${b || 1}x) + ${c}`,
        fn: (t) => t.mul(b || 1).sin().mul(a).add(c),
        scalar: (x) => a * Math.sin((b || 1) * x) + c,
      };
    case "exponential":
      return {
        label: `f(x) = ${a}·e^(${b || 1}x) + ${c}`,
        fn: (t) => t.mul(b || 1).clipByValue(-20, 20).exp().mul(a).add(c),
        scalar: (x) => a * Math.exp(Math.max(-20, Math.min(20, (b || 1) * x))) + c,
      };
    case "sigmoid":
      return {
        label: `f(x) = ${a}·σ(${b || 1}x) + ${c}`,
        fn: (t) => t.mul(b || 1).sigmoid().mul(a).add(c),
        scalar: (x) => a / (1 + Math.exp(-(b || 1) * x)) + c,
      };
    case "quadratic":
    default:
      return {
        label: `f(x) = ${a}x² + ${b}x + ${c}`,
        fn: (t) => t.square().mul(a).add(t.mul(b)).add(c),
        scalar: (x) => a * x * x + b * x + c,
      };
  }
}

/**
 * Calculează derivata reală folosind tf.grad (autodiferențiere TensorFlow.js).
 */
export function computeJaxGrad(
  fnType: JaxFunctionType,
  xValue: number,
  params: { a?: number; b?: number; c?: number; lr?: number; steps?: number } = {}
): JaxGradResult {
  const a = Number.isFinite(params.a) ? Number(params.a) : 1;
  const b = Number.isFinite(params.b) ? Number(params.b) : fnType === "quadratic" ? -4 : fnType === "cubic" ? -1 : 1;
  const c = Number.isFinite(params.c) ? Number(params.c) : fnType === "quadratic" ? 7 : 0;
  const lr = Math.min(0.5, Math.max(0.001, Number(params.lr) || 0.05));
  const steps = Math.min(60, Math.max(1, Math.floor(Number(params.steps) || 20)));
  const x0 = Number.isFinite(xValue) ? xValue : 0;

  const { label, fn, scalar } = buildJaxFn(fnType, a, b, c);
  const gradFn = tf.grad((t: tf.Tensor) => fn(t));

  const evalPoint = (val: number) =>
    tf.tidy(() => {
      const t = tf.scalar(val);
      const y = fn(t).dataSync()[0] ?? 0;
      const g = gradFn(t).dataSync()[0] ?? 0;
      return { y: Number(y), g: Number(g) };
    });

  const startEval = evalPoint(x0);
  const h = 1e-4;
  const finiteDiffCheck = (scalar(x0 + h) - scalar(x0 - h)) / (2 * h);

  const descentSteps: JaxGradResult["descentSteps"] = [];
  let curX = x0;
  for (let i = 0; i < steps; i++) {
    const ev = evalPoint(curX);
    descentSteps.push({
      step: i,
      x: Number(curX.toFixed(6)),
      fx: Number(ev.y.toFixed(6)),
      grad: Number(ev.g.toFixed(6)),
    });
    const nextX = curX - lr * ev.g;
    if (!Number.isFinite(nextX)) break;
    curX = nextX;
  }

  const finalEval = evalPoint(curX);
  return {
    fnType,
    label,
    x: Number(x0.toFixed(6)),
    fx: Number(startEval.y.toFixed(6)),
    gradient: Number(startEval.g.toFixed(6)),
    finiteDiffCheck: Number(finiteDiffCheck.toFixed(6)),
    descentSteps,
    optimizedX: Number(curX.toFixed(6)),
    optimizedFx: Number(finalEval.y.toFixed(6)),
  };
}

export function parseCsvXY(rawCsv: string): DataPointXY[] {
  const lines = String(rawCsv || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const points: DataPointXY[] = [];
  for (const line of lines) {
    const parts = line.split(/[;,\t]+/).map((p) => p.trim());
    if (parts.length < 2) continue;
    const x = Number(parts[0]);
    const y = Number(parts[1]);
    if (Number.isFinite(x) && Number.isFinite(y)) {
      points.push({ x, y });
    }
  }
  return points;
}

/**
 * Antrenează real un model mic tf.sequential (stil Keras) pe perechi (x, y) și returnează eroarea pe fiecare epocă + predicția.
 */
export async function trainKerasModel(
  data: DataPointXY[],
  opts: { epochs?: number; learningRate?: number; predictX?: number } = {}
): Promise<KerasTrainingResult> {
  if (!Array.isArray(data) || data.length < 2) {
    throw new Error("Introdu cel puțin 2 perechi numerice (x, y) pentru antrenare.");
  }
  const epochs = Math.min(200, Math.max(1, Math.floor(Number(opts.epochs) || 25)));
  const learningRate = Math.min(0.5, Math.max(0.0005, Number(opts.learningRate) || 0.05));
  const predictX = Number.isFinite(opts.predictX) ? Number(opts.predictX) : data[data.length - 1]!.x + 1;

  const xsVals = data.map((p) => p.x);
  const ysVals = data.map((p) => p.y);
  const xMin = Math.min(...xsVals);
  const xMax = Math.max(...xsVals);
  const xSpan = xMax - xMin || 1;
  const yMin = Math.min(...ysVals);
  const yMax = Math.max(...ysVals);
  const ySpan = yMax - yMin || 1;

  const normXs = xsVals.map((x) => (x - xMin) / xSpan);
  const normYs = ysVals.map((y) => (y - yMin) / ySpan);

  const xs = tf.tensor2d(normXs, [normXs.length, 1]);
  const ys = tf.tensor2d(normYs, [normYs.length, 1]);

  const model = tf.sequential();
  model.add(tf.layers.dense({ units: 8, activation: "tanh", inputShape: [1] }));
  model.add(tf.layers.dense({ units: 1 }));
  model.compile({
    optimizer: tf.train.adam(learningRate),
    loss: "meanSquaredError",
  });

  const lossHistory: Array<{ epoch: number; loss: number }> = [];
  try {
    await model.fit(xs, ys, {
      epochs,
      verbose: 0,
      callbacks: {
        onEpochEnd: (epoch, logs) => {
          const lossVal = Number(logs?.loss ?? 0);
          lossHistory.push({ epoch: epoch + 1, loss: Number(lossVal.toFixed(6)) });
        },
      },
    });

    const predInput = tf.tensor2d([(predictX - xMin) / xSpan], [1, 1]);
    const predOut = model.predict(predInput) as tf.Tensor;
    const normPred = predOut.dataSync()[0] ?? 0;
    predInput.dispose();
    predOut.dispose();

    const predictedY = Number((normPred * ySpan + yMin).toFixed(4));
    return {
      epochs,
      learningRate,
      samplesCount: data.length,
      lossHistory,
      initialLoss: lossHistory[0]?.loss ?? 0,
      finalLoss: lossHistory[lossHistory.length - 1]?.loss ?? 0,
      predictX,
      predictedY,
      backend: tf.getBackend() || "cpu",
    };
  } finally {
    xs.dispose();
    ys.dispose();
    model.dispose();
  }
}
