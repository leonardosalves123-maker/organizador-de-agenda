"use client";

import { useEffect } from "react";

// Rolagem automática da página ENQUANTO se arrasta uma tarefa (drag-and-drop
// HTML5) no Plano em modo "cards". Sem isso, só dá para soltar a tarefa nos dias
// já visíveis na tela; com isso, ao aproximar o ponteiro do topo/rodapé da
// viewport a página rola, permitindo escolher dias mais distantes (longevos).
//
// Funciona ouvindo o evento global `dragover` (o único que reporta a posição do
// ponteiro durante um arraste nativo) e rolando via requestAnimationFrame com
// velocidade proporcional à proximidade da borda.

const EDGE = 90; // px da borda em que a rolagem começa
const MAX_SPEED = 24; // px por frame no limite da borda

export function PlanDragScroll() {
  useEffect(() => {
    let velocity = 0;
    let raf: number | null = null;

    function step() {
      if (velocity !== 0) {
        window.scrollBy(0, velocity);
        raf = requestAnimationFrame(step);
      } else {
        raf = null;
      }
    }
    function ensureRunning() {
      if (raf === null && velocity !== 0) raf = requestAnimationFrame(step);
    }

    function onDragOver(e: DragEvent) {
      const y = e.clientY;
      const h = window.innerHeight;
      if (y < EDGE) {
        // Quanto mais perto do topo, mais rápido (negativo = sobe).
        velocity = -Math.ceil(((EDGE - y) / EDGE) * MAX_SPEED);
      } else if (y > h - EDGE) {
        velocity = Math.ceil(((y - (h - EDGE)) / EDGE) * MAX_SPEED);
      } else {
        velocity = 0;
      }
      ensureRunning();
    }
    function stop() {
      velocity = 0;
      if (raf !== null) {
        cancelAnimationFrame(raf);
        raf = null;
      }
    }

    window.addEventListener("dragover", onDragOver);
    window.addEventListener("drop", stop);
    window.addEventListener("dragend", stop);
    return () => {
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("drop", stop);
      window.removeEventListener("dragend", stop);
      stop();
    };
  }, []);

  return null;
}
