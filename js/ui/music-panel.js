import { el } from "../utils/dom.js";

// Reprodução local do Jogo 4: toca o ficheiro da música atual (assets/audio/music/) durante 5, 10 ou 15 s.
const DURATIONS = [5, 10, 15];

export function mountMusicPanel(container, getPreset) {
  let seconds = 10;
  let timer = null;
  let audio = null;
  const msg = el("p", { class: "muted small" }, "Escolhe a duração e carrega em Tocar.");
  const audioHost = el("div", { style: "margin-top:10px" });

  const durationButtons = DURATIONS.map((d) => el("button", {
    class: "btn " + (d === seconds ? "btn-secondary" : "btn-ghost"),
    "data-dur": String(d),
    onClick: () => setDuration(d),
  }, `${d} s`));

  function setDuration(d) {
    seconds = d;
    durationButtons.forEach((b) => {
      b.className = "btn " + (Number(b.dataset.dur) === d ? "btn-secondary" : "btn-ghost");
    });
  }

  function stop() {
    clearTimeout(timer);
    timer = null;
    if (audio) { audio.pause(); audio = null; }
    audioHost.replaceChildren();
  }

  function play() {
    const m = getPreset();
    stop();
    if (!m) return (msg.textContent = "Sem música nesta posição.");
    if (!m.src) return (msg.textContent = `Sem ficheiro para "${m.title}". Adiciona-o em assets/audio/music/ e preenche o src em js/data/music.js.`);
    audio = el("audio", { controls: "", src: m.src });
    audioHost.append(audio);
    audio.play().catch(() => { msg.textContent = `Não consegui tocar ${m.src}. Confirma que o ficheiro existe.`; });
    msg.textContent = `A tocar ${seconds} s.`;
    timer = setTimeout(stop, seconds * 1000);
  }

  container.append(
    el("h3", {}, "🎵 Excerto da música"),
    msg,
    el("div", { class: "controls-row", style: "margin-top:8px" },
      el("span", { class: "muted small" }, "Duração:"),
      ...durationButtons,
      el("button", { class: "btn btn-primary", onClick: play }, "▶ Tocar"),
      el("button", { class: "btn btn-ghost", onClick: stop }, "■ Parar")
    ),
    audioHost
  );
  return { stop };
}
