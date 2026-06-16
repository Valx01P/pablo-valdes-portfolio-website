"use client";
import { useEffect, useRef } from "react";

type Props = {
  darkMode: boolean;
};

const VERT = `
attribute vec2 a_pos;
void main() {
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

// Noir drifting-fog field. Dark mode: near-black with slow crimson embers and a
// heavy vignette + film grain. Light mode: a quiet warm paper grain so the cream
// theme stays readable. Mood is carried by motion, not brightness.
const FRAG = `
precision highp float;
uniform vec2 u_res;
uniform float u_time;
uniform float u_dark;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(a, b, u.x) + (c - a) * u.y * (1.0 - u.x) + (d - b) * u.x * u.y;
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 5; i++) {
    v += a * noise(p);
    p *= 2.02;
    a *= 0.5;
  }
  return v;
}

void main() {
  vec2 uv = gl_FragCoord.xy / u_res.xy;
  vec2 p = uv;
  p.x *= u_res.x / u_res.y;

  float t = u_time * 0.025;

  // domain-warped fog
  vec2 q = vec2(fbm(p * 1.8 + t), fbm(p * 1.8 - t + 5.2));
  float f = fbm(p * 2.6 + q * 1.4 + vec2(t * 0.5, -t * 0.35));

  // vignette toward the edges
  float vig = smoothstep(1.25, 0.15, length(uv - 0.5));

  // film grain
  float g = hash(gl_FragCoord.xy + fract(u_time)) * 0.05;

  // --- dark palette: blue embers over ink (SWAPPED) ---
  vec3 ink = vec3(0.035, 0.035, 0.05);
  vec3 blue = vec3(0.05, 0.13, 0.46);
  float ember = smoothstep(0.45, 0.95, f);
  vec3 darkCol = mix(ink, blue, ember * 0.6);
  darkCol *= vig;
  darkCol += g - 0.025;

  // --- light palette: original warm cream / tan ---
  vec3 paper = vec3(0.96, 0.93, 0.86);
  vec3 sand = vec3(0.90, 0.80, 0.62);
  vec3 lightCol = mix(paper, sand, f * 0.45);
  lightCol *= mix(0.9, 1.0, vig);
  lightCol += g * 0.4 - 0.02;

  vec3 col = mix(lightCol, darkCol, u_dark);
  gl_FragColor = vec4(col, 1.0);
}
`;

function compile(gl: WebGLRenderingContext, type: number, src: string) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

const ShaderBackground = ({ darkMode }: Props) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const darkRef = useRef(darkMode);
  darkRef.current = darkMode;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext("webgl", {
      antialias: false,
      alpha: false,
      powerPreference: "high-performance",
    });
    if (!gl) return;

    // Detect when WebGL is backed by a software rasterizer (SwiftShader /
    // llvmpipe / Mesa). That happens in headless Chromium (Lighthouse), in VMs,
    // and on machines without a usable GPU. There the fragment shader runs on
    // the CPU, so a continuous rAF loop would pin the main thread (huge TBT).
    // In that case we draw one frame and stop — the fog just holds still.
    let software = false;
    const dbg = gl.getExtension("WEBGL_debug_renderer_info");
    if (dbg) {
      const renderer = String(
        gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || ""
      ).toLowerCase();
      software = /swiftshader|software|llvmpipe|basic render|microsoft basic/.test(
        renderer
      );
    }

    const vs = compile(gl, gl.VERTEX_SHADER, VERT);
    const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) return;

    const program = gl.createProgram();
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
    gl.useProgram(program);

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 3, -1, -1, 3]),
      gl.STATIC_DRAW
    );
    const aPos = gl.getAttribLocation(program, "a_pos");
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const uRes = gl.getUniformLocation(program, "u_res");
    const uTime = gl.getUniformLocation(program, "u_time");
    const uDark = gl.getUniformLocation(program, "u_dark");

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // Render a single held frame (no animation loop) when the user asked for
    // reduced motion OR when there's no GPU to run the shader on.
    const reduced = prefersReduced || software;

    const resize = () => {
      // Full-detail resolution. This is cheap on a real GPU, and machines
      // without one only ever draw a single static frame (see `software`),
      // so high resolution never costs us the continuous main-thread time.
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const w = Math.max(1, Math.floor(window.innerWidth * dpr));
      const h = Math.max(1, Math.floor(window.innerHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(uRes, canvas.width, canvas.height);
    };
    resize();
    window.addEventListener("resize", resize);

    let raf = 0;
    let start = performance.now();
    let last = 0;
    const frameInterval = 1000 / 30; // cap at ~30fps; the motion is slow

    const draw = (now: number) => {
      if (!reduced) raf = requestAnimationFrame(draw);
      if (!reduced && now - last < frameInterval) return;
      last = now;
      const elapsed = reduced ? 8.0 : (now - start) / 1000;
      gl.uniform1f(uTime, elapsed);
      gl.uniform1f(uDark, darkRef.current ? 1.0 : 0.0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    if (reduced) {
      draw(performance.now());
    } else {
      raf = requestAnimationFrame(draw);
    }

    const onVisibility = () => {
      if (reduced) return;
      if (document.hidden) {
        cancelAnimationFrame(raf);
      } else {
        start = performance.now();
        raf = requestAnimationFrame(draw);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVisibility);
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      gl.deleteBuffer(buffer);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 -z-10 h-full w-full"
      style={{ pointerEvents: "none" }}
    />
  );
};

export default ShaderBackground;
