"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import type { Mesh, MeshBasicMaterial, MeshStandardMaterial, Line, LineBasicMaterial, WebGLRenderer } from "three";
import { usePageVisible, useReducedMotion } from "@/lib/browser-preferences";
import { buyerAppearance, buyerPosition, type BuyerEvaluation } from "@/lib/simulation-network";
import { Avatar, Badge } from "./ui";
import styles from "./simulation-network.module.css";

type PostContext = { headline: string; body: string; platform: string; productName: string };
type Props = {
  evaluations: BuyerEvaluation[];
  post?: PostContext;
  language?: "en" | "bn";
  errors: Record<string, string>;
};
type GraphNode = {
  id: number;
  evaluating: boolean;
  sphere: Mesh<import("three").SphereGeometry, MeshStandardMaterial>;
  ring: Mesh<import("three").RingGeometry, MeshBasicMaterial>;
  line: Line<import("three").BufferGeometry, LineBasicMaterial>;
  signal: Mesh<import("three").SphereGeometry, MeshBasicMaterial>;
};
type GraphControls = { zoom: (factor: number) => void; reset: () => void; render: () => void };

export const SimulationNetwork = memo(function SimulationNetwork({ evaluations, post, language = "en", errors }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const [hoveredId, setHoveredId] = useState<number | null>(null);
  const [focusedId, setFocusedId] = useState<number | null>(null);
  const labels = useRef(new Map<number, HTMLButtonElement>());
  const pressed = useRef<{ id: number; x: number; y: number; pointer: number } | null>(null);
  const graph = useRef<GraphControls | null>(null);
  const latest = useRef({ evaluations, reducedMotion: false, visible: true, networkVisible: true });
  const [rendererState, setRendererState] = useState<"loading" | "ready" | "unavailable">("loading");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [view, setView] = useState<"network" | "list">("network");
  const reducedMotion = useReducedMotion();
  const visible = usePageVisible();
  const ordered = useMemo(() => [...evaluations].sort((a, b) => a.id - b.id), [evaluations]);
  const layoutKey = ordered.map((item) => item.id).join(",");
  const selected = evaluations.find((item) => item.id === selectedId);
  const responses = evaluations.filter((item) => item.status === "completed" && item.output);
  const bubbleId = hoveredId ?? focusedId;
  const showList = view === "list" || rendererState === "unavailable";

  useEffect(() => {
    latest.current = { evaluations, reducedMotion, visible, networkVisible: view === "network" && rendererState !== "unavailable" };
    graph.current?.render();
  }, [evaluations, reducedMotion, visible, view, rendererState]);

  useEffect(() => {
    const container = host.current;
    if (!container || !layoutKey) return;
    let cancelled = false;
    let dispose: (() => void) | undefined;
    let renderer: WebGLRenderer | undefined;

    async function initialize() {
      try {
        const [THREE, { OrbitControls }] = await Promise.all([
          import("three"), import("three/addons/controls/OrbitControls.js"),
        ]);
        if (cancelled || !container) return;
        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(43, 1, 0.1, 100);
        camera.position.set(0, 2, 25);
        renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "low-power" });
        const activeRenderer = renderer;
        activeRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
        activeRenderer.setClearColor(0x000000, 0);
        activeRenderer.domElement.setAttribute("aria-hidden", "true");
        container.prepend(activeRenderer.domElement);
        const controls = new OrbitControls(camera, container);
        controls.enablePan = false;
        controls.minDistance = 15;
        controls.maxDistance = 38;
        controls.enableDamping = true;
        controls.dampingFactor = 0.09;
        controls.autoRotateSpeed = 0.28;
        controls.rotateSpeed = 0.7;
        controls.zoomSpeed = 0.65;
        scene.add(new THREE.HemisphereLight(0xffffff, 0x8297a8, 2.1));
        const light = new THREE.DirectionalLight(0xffffff, 2.2);
        light.position.set(-4, 8, 10);
        scene.add(light);
        const sphereGeometry = new THREE.SphereGeometry(0.28, 18, 14);
        const ringGeometry = new THREE.RingGeometry(0.42, 0.46, 32);
        const signalGeometry = new THREE.SphereGeometry(0.075, 8, 6);
        const origin = new THREE.Vector3();
        const ids = layoutKey.split(",").map(Number);
        const nodes: GraphNode[] = ids.map((id, index) => {
          const position = new THREE.Vector3(...buyerPosition(index, ids.length));
          const sphere = new THREE.Mesh(sphereGeometry, new THREE.MeshStandardMaterial({ roughness: 0.45 }));
          sphere.position.copy(position);
          const ring = new THREE.Mesh(ringGeometry, new THREE.MeshBasicMaterial({ transparent: true, side: THREE.DoubleSide }));
          ring.position.copy(position);
          const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([origin, position]), new THREE.LineBasicMaterial({ transparent: true }));
          const signal = new THREE.Mesh(signalGeometry, new THREE.MeshBasicMaterial());
          scene.add(sphere, ring, line, signal);
          return { id, evaluating: false, sphere, ring, line, signal };
        });
        const center = new THREE.Mesh(new THREE.SphereGeometry(0.7, 20, 16), new THREE.MeshStandardMaterial({ emissiveIntensity: 0.36, roughness: 0.35 }));
        scene.add(center);
        const halo = new THREE.Mesh(new THREE.SphereGeometry(0.93, 24, 16),
          new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.12, depthWrite: false, side: THREE.BackSide }));
        scene.add(halo);
        const palette: Record<string, string> = {};
        function updatePalette() {
          const computed = getComputedStyle(container!);
          for (const [key, variable] of Object.entries({ queued: "--secondary", evaluating: "--accent", completed: "--accent", failed: "--secondary", interest: "--success", questions: "--warning", objections: "--danger" })) {
            palette[key] = computed.getPropertyValue(variable).trim();
          }
          center.material.color.set(palette.evaluating);
          center.material.emissive.set(palette.evaluating);
          halo.material.color.set(palette.evaluating);
        }
        updatePalette();
        const projected = new THREE.Vector3();
        let frame = 0;
        let previousTime = 0;
        let interacting = false;
        let resumeAt = 0;
        let zoomTarget: number | null = null;
        let dirty = true;
        let width = 1;
        let height = 1;
        const project = (element: HTMLElement | null | undefined, position: import("three").Vector3) => {
          if (!element) return;
          projected.copy(position).project(camera);
          const inView = projected.z > -1 && projected.z < 1 && Math.abs(projected.x) < 1.15 && Math.abs(projected.y) < 1.15;
          element.style.visibility = inView ? "visible" : "hidden";
          const scale = THREE.MathUtils.clamp(24 / camera.position.distanceTo(position), 0.68, 1.12);
          element.style.transform = `translate(-50%, -50%) translate(${(projected.x + 1) * width / 2}px, ${(-projected.y + 1) * height / 2}px) scale(${scale})`;
          element.style.zIndex = String(Math.round((1 - projected.z) * 1000));
          // Responses open away from the post and stay inside narrow viewports.
          element.dataset.bubbleSide = projected.y < 0 ? "below" : "above";
          element.dataset.bubbleAlign = projected.x > 0.5 ? "end" : projected.x < -0.5 ? "start" : "center";
        };
        function syncAppearance() {
          const byId = new Map(latest.current.evaluations.map(item => [item.id, buyerAppearance(item)]));
          for (const node of nodes) {
            const appearance = byId.get(node.id);
            if (!appearance) continue;
            const color = palette[appearance.reaction ?? appearance.phase];
            node.evaluating = appearance.phase === "evaluating";
            node.sphere.material.color.set(color);
            node.line.material.color.set(color);
            node.ring.material.color.set(color);
            node.signal.material.color.set(color);
            node.line.material.opacity = node.evaluating ? 0.46 : 0.16;
            node.ring.visible = node.evaluating || appearance.phase === "failed";
            node.ring.material.opacity = node.evaluating ? 0.55 : 0.3;
          }
          controls.enabled = latest.current.networkVisible;
          controls.enableDamping = !latest.current.reducedMotion;
          invalidate();
        }

        function invalidate() {
          dirty = true;
          if (!frame && !cancelled && latest.current.visible && latest.current.networkVisible) {
            frame = requestAnimationFrame(animate);
          }
        }
        function animate(time: number) {
          frame = 0;
          const state = latest.current;
          if (cancelled || !state.visible || !state.networkVisible) {
            previousTime = 0;
            return;
          }
          const dt = Math.min((time - previousTime) / 1000, 0.05);
          previousTime = time;
          controls.autoRotate = !state.reducedMotion && !interacting && time >= resumeAt;
          if (zoomTarget !== null) {
            const radius = camera.position.length();
            const remaining = zoomTarget - radius;
            if (state.reducedMotion || Math.abs(remaining) < 0.01) {
              camera.position.setLength(zoomTarget);
              zoomTarget = null;
            } else {
              camera.position.setLength(radius + remaining * (1 - Math.exp(-14 * dt)));
            }
            dirty = true;
          }
          const moved = controls.update(dt);
          camera.updateMatrixWorld();
          for (const node of nodes) {
            if (dirty || moved) {
              project(labels.current.get(node.id), node.sphere.position);
              node.ring.quaternion.copy(camera.quaternion);
            }
            node.signal.visible = node.evaluating && !state.reducedMotion;
            if (node.signal.visible) node.signal.position.copy(node.sphere.position).multiplyScalar((time / 2200 + node.id * 0.17) % 1);
          }
          activeRenderer.render(scene, camera);
          dirty = false;
          if (!state.reducedMotion || zoomTarget !== null) frame = requestAnimationFrame(animate);
        }
        function pause() {
          controls.autoRotate = false;
          resumeAt = performance.now() + 2400;
        }
        function beginInteraction() { interacting = true; zoomTarget = null; pause(); }
        function endInteraction() { interacting = false; pause(); invalidate(); }
        function zoom(factor: number) {
          pause();
          zoomTarget = THREE.MathUtils.clamp((zoomTarget ?? camera.position.length()) * factor, controls.minDistance, controls.maxDistance);
          invalidate();
        }
        function wheel(event: WheelEvent) {
          if (!controls.enabled) return;
          event.preventDefault();
          event.stopImmediatePropagation();
          const units = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? height : 1;
          zoom(Math.exp(THREE.MathUtils.clamp(event.deltaY * units * 0.0012, -0.5, 0.5)));
        }
        function resize() {
          width = Math.max(1, container!.clientWidth);
          height = Math.max(1, container!.clientHeight);
          // Keep the entire network framed on narrow screens, including labels.
          camera.aspect = width / height;
          camera.fov = Math.max(43, THREE.MathUtils.radToDeg(2 * Math.atan(11 / (25 * camera.aspect))));
          camera.updateProjectionMatrix();
          activeRenderer.setSize(width, height);
          invalidate();
        }
        const resizeObserver = new ResizeObserver(resize);
        resizeObserver.observe(container);
        const themeObserver = new MutationObserver(() => { updatePalette(); syncAppearance(); });
        themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "class"] });
        const contextLost = (event: Event) => {
          event.preventDefault();
          cancelAnimationFrame(frame);
          frame = 0;
          setRendererState("unavailable");
        };
        activeRenderer.domElement.addEventListener("webglcontextlost", contextLost);
        controls.addEventListener("start", beginInteraction);
        controls.addEventListener("end", endInteraction);
        // Direct manipulation still needs a frame when reduced motion stops the loop.
        function controlChanged() {
          if (latest.current.reducedMotion) invalidate();
        }
        controls.addEventListener("change", controlChanged);
        container.addEventListener("wheel", wheel, { capture: true, passive: false });
        container.addEventListener("pointermove", pause);
        container.addEventListener("focusin", pause);
        graph.current = {
          zoom,
          reset() { pause(); zoomTarget = null; controls.reset(); invalidate(); },
          render: syncAppearance,
        };
        syncAppearance();
        dispose = () => {
          graph.current = null;
          resizeObserver.disconnect();
          themeObserver.disconnect();
          cancelAnimationFrame(frame);
          container.removeEventListener("wheel", wheel, true);
          container.removeEventListener("pointermove", pause);
          container.removeEventListener("focusin", pause);
          controls.removeEventListener("change", controlChanged);
          controls.removeEventListener("start", beginInteraction);
          controls.removeEventListener("end", endInteraction);
          halo.geometry.dispose();
          halo.material.dispose();
          controls.dispose();
          activeRenderer.domElement.removeEventListener("webglcontextlost", contextLost);
          for (const node of nodes) {
            node.sphere.material.dispose(); node.ring.material.dispose();
            node.line.geometry.dispose(); node.line.material.dispose(); node.signal.material.dispose();
          }
          sphereGeometry.dispose(); ringGeometry.dispose(); signalGeometry.dispose();
          center.geometry.dispose(); center.material.dispose();
          activeRenderer.dispose();
          activeRenderer.domElement.remove();
        };
        resize();
        setRendererState("ready");
      } catch {
        if (dispose) dispose();
        else { renderer?.dispose(); renderer?.domElement.remove(); }
        if (!cancelled) setRendererState("unavailable");
      }
    }
    void initialize();
    return () => { cancelled = true; dispose?.(); };
  }, [layoutKey]);

  const stateLabel = (item: BuyerEvaluation) => {
    const appearance = buyerAppearance(item);
    return item.status === "completed" && item.output?.evaluation_source === "fallback" ? `${appearance.label} · Rule-based fallback` : appearance.label;
  };

  return (
    <div className={styles.layout}>
      <section className={styles.network} aria-labelledby="buyer-network-title">
        <div className={styles.toolbar}>
          <div><h2 id="buyer-network-title">Around your post</h2><p>{evaluations.length} simulated buyers, individual perspectives</p></div>
          <button type="button" className={styles.viewButton} onClick={() => setView(view === "network" ? "list" : "network")} aria-pressed={view === "list"} disabled={rendererState === "unavailable"}>{view === "list" ? "Show network" : "Show buyer list"}</button>
        </div>
        <div className={styles.legend} aria-label="Buyer network legend">
          <span data-state="queued"><i />Queued</span><span data-state="evaluating"><i />Evaluating</span>
          <span data-reaction="interest"><i />Interest</span><span data-reaction="questions"><i />Questions</span><span data-reaction="objections"><i />Objections</span><span data-state="failed"><i />Needs retry</span>
        </div>
        {rendererState === "unavailable" && <p className={styles.fallback} role="status">3D is unavailable in this browser. All buyer states and responses are available below.</p>}
        <div className={styles.viewport} data-list={showList}>
          <div ref={host} className={styles.scene}
            onPointerDownCapture={(event) => {
              const button = (event.target as Element).closest<HTMLButtonElement>("button[data-buyer]");
              pressed.current = !showList && button && event.isPrimary && event.button === 0
                ? { id: Number(button.dataset.buyer), x: event.clientX, y: event.clientY, pointer: event.pointerId } : null;
            }}
            onPointerUpCapture={(event) => {
              const start = pressed.current;
              pressed.current = null;
              if (start?.pointer === event.pointerId && Math.hypot(event.clientX - start.x, event.clientY - start.y) < 6) setSelectedId(start.id);
            }}
            onPointerCancel={() => { pressed.current = null; }} role="group" aria-label="Interactive 3D buyer network" aria-describedby="buyer-network-help" data-ready={rendererState === "ready"}>
            <article className={styles.post} aria-label="Post under review">
              <span className={styles.postIcon} aria-hidden="true">▤</span>
              <small>{post?.platform || "Product post"}</small>
              <h3>{post?.headline || "Your saved post"}</h3>
              {post?.productName && <strong>{post.productName}</strong>}
              <p>{post?.body || "Buyer responses appear as each evaluation completes."}</p>
            </article>
            {ordered.map((item) => {
              const appearance = buyerAppearance(item);
              return <button type="button" key={item.id} ref={(element) => { if (element) labels.current.set(item.id, element); else labels.current.delete(item.id); }}
                className={styles.node} data-buyer={item.id} data-state={appearance.phase} data-reaction={appearance.reaction ?? undefined} data-selected={selectedId === item.id}
                onPointerEnter={(event) => {
                  if (event.pointerType !== "touch") setHoveredId(item.id);
                }}
                onPointerLeave={() => setHoveredId(null)}
                onFocus={(event) => {
                  if (event.currentTarget.matches(":focus-visible")) setFocusedId(item.id);
                }}
                onBlur={() => setFocusedId(null)}
                onClick={(event) => { if (showList || event.detail === 0) setSelectedId(item.id); }} aria-label={`Inspect ${item.profile.name}: ${stateLabel(item)}`} aria-pressed={selectedId === item.id}>
                <span className={styles.nodeAvatar}>{item.profile.initials}<span aria-hidden="true">{appearance.phase === "completed" ? "✓" : appearance.phase === "failed" ? "!" : appearance.phase === "evaluating" ? "…" : ""}</span></span>
                <strong>{item.profile.name}</strong><small>{appearance.label}</small>
                {appearance.phase === "completed" && item.output && bubbleId === item.id && <span className={styles.bubble} key={`${item.id}-response`} lang={language}>{item.output.comment}</span>}
              </button>;
            })}
          </div>
          {rendererState === "loading" && !showList && <p className={styles.loading} role="status">Opening your buyer network…</p>}
        </div>
        {!showList && <div className={styles.navigation}>
          <p id="buyer-network-help">Drag to rotate. Scroll or pinch to zoom. Select a buyer to inspect.</p>
          <div><button type="button" aria-label="Zoom in on buyer network" onClick={() => graph.current?.zoom(0.85)} disabled={rendererState !== "ready"}>+</button><button type="button" aria-label="Zoom out of buyer network" onClick={() => graph.current?.zoom(1.15)} disabled={rendererState !== "ready"}>−</button><button type="button" onClick={() => graph.current?.reset()} disabled={rendererState !== "ready"}>Reset view</button></div>
        </div>}
        {showList && <p id="buyer-network-help" className={styles.listHelp}>Select a buyer to inspect their evaluation and response.</p>}
      </section>
      <aside className={styles.sidebar} aria-label="Live buyer activity">
        <section className={styles.inspector} aria-labelledby="buyer-details-title">
          <h2 id="buyer-details-title">Buyer details</h2>
          {selected ? <>
            <div className={styles.identity}><Avatar persona={selected.profile} /><div><h3>{selected.profile.name}</h3><p>{selected.profile.role}</p></div></div>
            <Badge tone={buyerAppearance(selected).reaction === "interest" ? "green" : buyerAppearance(selected).reaction === "objections" ? "red" : selected.status === "running" ? "blue" : "amber"}>{stateLabel(selected)}</Badge>
            <dl><div><dt>Location</dt><dd>{selected.profile.location}</dd></div><div><dt>Budget</dt><dd>{selected.profile.budget}</dd></div><div><dt>Looking for</dt><dd lang={selected.profile.description_language}>{selected.profile.need}</dd></div></dl>
            {selected.status === "running" && <p>Reading your post and weighing this buyer’s concerns{selected.attempts > 1 ? ` · attempt ${selected.attempts}` : ""}.</p>}
            {selected.status === "failed" && <p>{errors[selected.error_code ?? ""] ?? "This evaluation could not finish. Retry it from the report."}</p>}
            {selected.status === "queued" && <p>Waiting for an evaluation worker. No response yet.</p>}
            {selected.status === "completed" && selected.output && <div className={styles.verdict} lang={language}><blockquote>“{selected.output.comment}”</blockquote><p>{selected.output.reason}</p><h4>Buyer’s question</h4><p>{selected.output.question}</p>{selected.output.objections && selected.output.objections.length > 0 && <><h4>Objections</h4><ul>{selected.output.objections.map((objection, index) => <li key={index}>{objection}</li>)}</ul></>}</div>}
          </> : <div className={styles.emptyInspector}><span aria-hidden="true">◎</span><p>Select any buyer in the network or feed to see their priorities and response.</p></div>}
        </section>
        <section className={styles.feed} aria-labelledby="buyer-feed-title">
          <div className={styles.feedHeading}><h2 id="buyer-feed-title">Live responses</h2><span>{responses.length} received</span></div>
          <div className={styles.feedEntries} role="log" aria-live="polite" aria-relevant="additions" aria-label="Buyer comment feed">
            {responses.map((item) => <article className={styles.feedEntry} key={item.id} data-reaction={buyerAppearance(item).reaction ?? undefined}>
              <button type="button" className={styles.feedPerson} onClick={() => setSelectedId(item.id)} aria-label={`View ${item.profile.name}'s buyer details`}><Avatar persona={item.profile} /><span><strong>{item.profile.name}</strong><small>{stateLabel(item)}</small></span></button>
              <p lang={language}>{item.output!.comment}</p>
            </article>)}
            {!responses.length && <p className={styles.emptyFeed}>Waiting for the first buyer response. Comments will appear here when evaluations finish.</p>}
          </div>
        </section>
      </aside>
    </div>
  );
});
