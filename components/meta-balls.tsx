"use client";

/*
 * Based on MetaBalls from React Bits (https://reactbits.dev/animations/meta-balls),
 * MIT + Commons Clause, © David Haz. Cut down to what BLOB uses, drawn with plain
 * WebGL2 instead of ogl, and coloured with the brand gradient.
 */

import { useEffect, useRef } from "react";

const COUNT = 9;
const SLOTS = COUNT + 1;

const VERTEX = `#version 300 es
in vec2 position;
void main() { gl_Position = vec4(position, 0.0, 1.0); }`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uSize;
uniform float uUnit;
uniform vec3 uBalls[${SLOTS}];
uniform vec3 uFrom;
uniform vec3 uMid;
uniform vec3 uTo;
out vec4 color;
void main() {
  // One unit is half the parent's shorter side. The middle is 0,0.
  float unit = uUnit;
  vec2 p = (gl_FragCoord.xy - 0.5 * uSize) / unit;
  float field = 0.0;
  vec2 grad = vec2(0.0);
  for (int i = 0; i < ${SLOTS}; i++) {
    vec2 d = p - uBalls[i].xy;
    float q = max(dot(d, d), 1e-5);
    float v = uBalls[i].z * uBalls[i].z / q;
    field += v;
    grad -= 2.0 * v / q * d;
  }
  float edge = max(length(grad) / unit, 1e-6);
  float alpha = field > 4.0 ? 1.0 : clamp((field - 1.3) / edge + 0.5, 0.0, 1.0);
  float t = clamp(0.5 + 0.42 * (p.x - p.y), 0.0, 1.0);
  vec3 c = t < 0.5 ? mix(uFrom, uMid, t * 2.0) : mix(uMid, uTo, t * 2.0 - 1.0);
  color = vec4(c * alpha, alpha);
}`;

const rgb = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [
    number,
    number,
    number,
  ];

/** Always the same scatter, so the picture is the same on every visit. */
const BALLS = Array.from({ length: COUNT }, (_, i) => {
  const r = (n: number) => {
    const x = Math.sin((i + 1) * 127.1 + n * 311.7) * 43758.5453;
    return x - Math.floor(x);
  };
  return {
    radius: 0.07 + r(1) * 0.12,
    reach: 0.72 + r(2) * 0.4,
    angle: (i / COUNT) * Math.PI * 2,
    speed: (0.1 + r(3) * 0.13) * (r(4) > 0.5 ? 1 : -1),
    sway: r(5) * Math.PI * 2,
  };
});

/**
 * Large slow drops of colour that merge around a big one in the middle and
 * follow the pointer. Sized by its `relative` parent, but drops may swim a little
 * past it. Stops when off screen.
 */
export function MetaBalls({
  core = 0.62,
  className = "",
}: {
  /** Size of the drop in the middle, as a share of half the shorter side. */
  core?: number;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const gl = canvas?.getContext("webgl2", {
      alpha: true,
      antialias: false,
      premultipliedAlpha: true,
      powerPreference: "low-power",
    });
    if (!canvas || !gl) return;

    const program = gl.createProgram()!;
    for (const [type, source] of [
      [gl.VERTEX_SHADER, VERTEX],
      [gl.FRAGMENT_SHADER, FRAGMENT],
    ] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 3, -1, -1, 3]),
      gl.STATIC_DRAW,
    );
    const position = gl.getAttribLocation(program, "position");
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

    const at = (name: string) => gl.getUniformLocation(program, name);
    const uSize = at("uSize");
    const uUnit = at("uUnit");
    const uBalls = at("uBalls");
    const css = getComputedStyle(document.documentElement);
    for (const [uniform, token] of [
      ["uFrom", "--color-accent-pink"],
      ["uMid", "--color-accent-coral"],
      ["uTo", "--color-accent-orange"],
    ] as const) {
      gl.uniform3fv(at(uniform), rgb(css.getPropertyValue(token).trim()));
    }

    const still = matchMedia("(prefers-reduced-motion: reduce)");
    const data = new Float32Array(SLOTS * 3);
    const pointer = { x: 0, y: 0, tx: 0, ty: 0, size: 0, tsize: 0 };
    let frame = 0;
    let visible = false;
    let last = 0;
    let time = 0;
    let ratio = 1;
    let unit = 1;

    const draw = (now: number) => {
      frame = 0;
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
      last = now;
      time += dt;
      const follow = 1 - Math.exp(-dt * 7);
      pointer.x += (pointer.tx - pointer.x) * follow;
      pointer.y += (pointer.ty - pointer.y) * follow;
      pointer.size += (pointer.tsize - pointer.size) * follow;

      // Drops start inside the middle one and swim out.
      const out = still.matches ? 1 : 1 - Math.pow(1 - Math.min(1, time / 1.4), 3);
      BALLS.forEach((b, i) => {
        const a = b.angle + time * b.speed;
        const reach = b.reach * (0.86 + 0.14 * Math.sin(time * 0.6 + b.sway)) * out;
        data[i * 3] = Math.cos(a) * reach;
        data[i * 3 + 1] = Math.sin(a) * reach;
        data[i * 3 + 2] = b.radius;
      });
      // The first drop is the big one in the middle, the last one sits on the pointer.
      data[0] = 0;
      data[1] = 0;
      data[2] = core;
      data[COUNT * 3] = pointer.x;
      data[COUNT * 3 + 1] = pointer.y;
      data[COUNT * 3 + 2] = pointer.size;

      gl.uniform2f(uSize, canvas.width, canvas.height);
      gl.uniform1f(uUnit, unit * ratio);
      gl.uniform3fv(uBalls, data);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      canvas.style.opacity = "1";
      if (canvas.previousElementSibling) {
        (canvas.previousElementSibling as HTMLElement).style.opacity = "0";
      }
      if (visible && !still.matches) frame = requestAnimationFrame(draw);
    };
    const start = () => {
      if (frame || !visible) return;
      last = 0;
      frame = requestAnimationFrame(draw);
    };

    const resize = new ResizeObserver(() => {
      const box = canvas.getBoundingClientRect();
      const parent = canvas.parentElement!;
      ratio = Math.min(devicePixelRatio || 1, 1.5);
      unit = Math.min(parent.clientWidth, parent.clientHeight) / 2;
      canvas.width = Math.max(1, Math.round(box.width * ratio));
      canvas.height = Math.max(1, Math.round(box.height * ratio));
      gl.viewport(0, 0, canvas.width, canvas.height);
      start();
    });
    resize.observe(canvas);
    const seen = new IntersectionObserver(([entry]) => {
      visible = !!entry?.isIntersecting;
      start();
    });
    seen.observe(canvas);

    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const box = canvas.getBoundingClientRect();
      const x = (e.clientX - box.left - box.width / 2) / unit;
      const y = (box.top + box.height / 2 - e.clientY) / unit;
      const near = Math.hypot(x, y) < 2;
      pointer.tsize = near ? 0.22 : 0;
      if (near) {
        pointer.tx = x;
        pointer.ty = y;
      }
    };
    addEventListener("pointermove", move, { passive: true });

    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      seen.disconnect();
      removeEventListener("pointermove", move);
      gl.deleteProgram(program);
    };
  }, [core]);

  return (
    <div className={`pointer-events-none absolute inset-0 ${className}`} aria-hidden>
      {/* What people see without WebGL, and until the first frame. */}
      <div className="absolute inset-[14%] blob-a bg-accent-gradient transition-opacity duration-300" />
      <canvas
        ref={ref}
        className="absolute -inset-1/4 h-[150%] w-[150%] opacity-0 transition-opacity duration-300"
      />
    </div>
  );
}
