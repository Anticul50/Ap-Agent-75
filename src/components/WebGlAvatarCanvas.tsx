import React, { useEffect, useRef, useState } from "react";

/**
 * Real-time WebGL2 3D lit orb shader canvas demonstrating live GPU rendering
 * capability for AURA 3D avatars (#29 Google Filament WebGL2/WASM readiness).
 */
export function WebGlAvatarCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext("webgl2");
    if (!gl) {
      setError("WebGL2 nu este disponibil în acest browser.");
      return;
    }

    const vsSource = `#version 300 es
      in vec2 aPos;
      out vec2 vUv;
      void main() {
        vUv = aPos;
        gl_Position = vec4(aPos, 0.0, 1.0);
      }
    `;

    const fsSource = `#version 300 es
      precision highp float;
      in vec2 vUv;
      uniform float uTime;
      out vec4 outColor;

      void main() {
        vec2 p = vUv;
        p.x *= 1.85;
        float r2 = dot(p, p);
        vec3 bg = vec3(0.071, 0.059, 0.141);
        if (r2 > 0.72) {
          float glow = exp(-2.8 * (r2 - 0.72));
          outColor = vec4(bg + vec3(0.28, 0.16, 0.58) * glow * 0.55, 1.0);
          return;
        }
        float z = sqrt(max(0.0, 0.72 - r2));
        vec3 n = normalize(vec3(p, z));
        float wave = sin(n.x * 6.0 + uTime * 1.8) * cos(n.y * 6.0 - uTime * 1.4) * 0.12;
        n = normalize(n + vec3(wave, wave * 0.7, 0.0));

        vec3 lightDir = normalize(vec3(cos(uTime * 0.9) * 0.7, 0.65, 0.85));
        vec3 viewDir = vec3(0.0, 0.0, 1.0);
        vec3 halfVec = normalize(lightDir + viewDir);

        float diff = max(dot(n, lightDir), 0.0);
        float spec = pow(max(dot(n, halfVec), 0.0), 42.0);
        float fresnel = pow(1.0 - max(dot(n, viewDir), 0.0), 3.0);

        vec3 baseColor = mix(vec3(0.26, 0.15, 0.64), vec3(0.56, 0.30, 0.96), 0.5 + 0.5 * sin(uTime + n.y * 3.0));
        vec3 col = baseColor * (0.28 + 0.78 * diff) + vec3(0.75, 0.58, 1.0) * spec * 0.85 + vec3(0.32, 0.84, 0.78) * fresnel * 0.5;
        outColor = vec4(col, 1.0);
      }
    `;

    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type);
      if (!sh) return null;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    };

    const vs = compile(gl.VERTEX_SHADER, vsSource);
    const fs = compile(gl.FRAGMENT_SHADER, fsSource);
    if (!vs || !fs) {
      setError("Compilarea shaderului WebGL2 a eșuat.");
      return;
    }

    const prog = gl.createProgram();
    if (!prog) return;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );

    const loc = gl.getAttribLocation(prog, "aPos");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const uTime = gl.getUniformLocation(prog, "uTime");

    let rafId = 0;
    const start = performance.now();
    const render = (now: number) => {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform1f(uTime, (now - start) / 1000);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      rafId = requestAnimationFrame(render);
    };
    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, []);

  if (error) {
    return <p className="text-xs text-amber-300">{error}</p>;
  }

  return (
    <canvas
      ref={canvasRef}
      width={340}
      height={130}
      aria-label="Avatar 3D WebGL2 în timp real"
      className="w-full h-[130px] rounded-lg border border-purple-900/60 block"
    />
  );
}
