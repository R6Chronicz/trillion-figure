// "Make your own figure": photo -> TRILLION 3D caricature, using free Hugging Face image-edit Spaces.
// Each visitor uses their own free daily GPU quota (or their own HF token). No keys live in this file.
(() => {
  const GRADIO = "https://cdn.jsdelivr.net/npm/@gradio/client@2.7.2/+esm";
  const MODELS = [
    { space: "black-forest-labs/FLUX.1-Kontext-Dev", endpoint: "/infer",
      args: (img, prompt) => ({ input_image: img, prompt, seed: 0, randomize_seed: true, guidance_scale: 2.5, steps: 28 }) },
    { space: "Qwen/Qwen-Image-Edit", endpoint: "/infer",
      args: (img, prompt) => ({ image: img, prompt, seed: 0, randomize_seed: true, true_guidance_scale: 4, num_inference_steps: 40, rewrite_prompt: false }) },
  ];

  // The TRILLION look is only three things: a big head, big glossy eyes and soft vinyl skin.
  // Everything else (hair, facial hair, glasses, clothes, pose, expression) stays as it is in the photo.
  const STYLE = [
    "Turn the person in this photo into a 3D CGI collectible vinyl figure in a Pixar-like style.",
    "Apply only these three changes: 1) an oversized head on a smaller body, 2) big round glossy eyes with bright catchlights, keeping their own eye colour, 3) smooth soft vinyl skin with a gentle glow and no pores, keeping their own skin tone.",
    "Do not add or remove anything else: keep their own hairstyle, facial hair or lack of it, glasses or lack of them, clothing, pose and expression exactly as they are in the photo.",
    "Soft diffused studio lighting, plain seamless very light grey background, high quality 3D render.",
  ].join(" ");
  const FRAMING = {
    portrait: "Frame it as a centred head-and-shoulders portrait.",
    full: "Show the whole figure standing, head about a third of the total height, feet visible, centred.",
  };

  const $ = id => document.getElementById(id);
  const input = $("photoInput"), drop = $("drop"), preview = $("photoPreview"), empty = $("dropEmpty");
  const makeBtn = $("makeBtn"), saveBtn = $("saveBtn"), statusEl = $("makerStatus");
  const resultImg = $("resultImg"), sample = $("resultSample"), busy = $("busy"), busyText = $("busyText");
  const caption = $("resultCaption"), tokenEl = $("hfToken"), notice = $("makerNotice");
  const chooseBtn = $("chooseBtn"), dropChange = $("dropChange");
  const OFFLINE = !!window.TRILLION_ARTIFACT;   // inside the claude.ai link the page can't reach outside AI services
  let photoBlob = null, working = false;

  // Click the box (or the button, or press Enter/Space on the box) to open the file picker.
  const openPicker = () => { input.value = ""; input.click(); };
  drop.addEventListener("click", openPicker);
  chooseBtn.addEventListener("click", openPicker);
  drop.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openPicker(); } });

  const LIVE = "https://r6chronicz.github.io/trillion-figure/#make";
  if (OFFLINE) {
    notice.hidden = false;
    notice.replaceChildren(
      "This preview can't reach the AI. Make your figure on the live site: ",
      Object.assign(document.createElement("a"), { href: LIVE, target: "_blank", rel: "noopener", textContent: "r6chronicz.github.io/trillion-figure" })
    );
    makeBtn.textContent = "Open the live site";
    makeBtn.disabled = false;
  }

  try { tokenEl.value = localStorage.getItem("trillion.hf") || ""; } catch {}
  tokenEl.addEventListener("change", () => { try { localStorage.setItem("trillion.hf", tokenEl.value.trim()); } catch {} });

  const say = (msg, kind = "") => { statusEl.textContent = msg; statusEl.dataset.kind = kind; };

  // Shrink big phone photos to 1024px so uploads and generation are quick.
  async function prepare(file) {
    const bmp = await createImageBitmap(file);
    const s = Math.min(1, 1024 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise(r => c.toBlob(r, "image/jpeg", 0.92));
  }

  async function takeFile(file) {
    if (!file || !file.type.startsWith("image/")) { say("That file isn't an image. Choose a JPG, PNG or HEIC photo.", "err"); return; }
    try { photoBlob = await prepare(file); }
    catch { say("Couldn't read that photo. Try a JPG or PNG.", "err"); return; }
    preview.src = URL.createObjectURL(photoBlob); preview.hidden = false; empty.hidden = true; dropChange.hidden = false;
    chooseBtn.textContent = "📁 Change photo";
    if (OFFLINE) { say("To turn it into your figure, open the live site (button above)."); return; }
    makeBtn.disabled = false; say("Ready. Pick a framing and press Make my figure.");
  }

  input.addEventListener("change", () => takeFile(input.files[0]));
  ["dragenter", "dragover"].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add("is-over"); }));
  ["dragleave", "drop"].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove("is-over"); }));
  drop.addEventListener("drop", e => takeFile(e.dataTransfer.files[0]));

  function friendly(err) {
    const m = String(err?.message || err || "");
    if (/quota|exceeded/i.test(m)) return tokenEl.value.trim()
      ? "Your Hugging Face token's free daily limit is used up too. Try again tomorrow."
      : "The free AI limit for your internet connection is used up for today. Follow the 3 steps below to add a free Hugging Face token (takes about 2 minutes), then press Make my figure again.";
    if (/No GPU|queue|too busy|timed? ?out/i.test(m)) return "The free AI is busy right now. Wait a minute and try again.";
    if (/token|unauthor|401|403/i.test(m)) return "That Hugging Face token was refused. Check it, or clear it to use the free limit.";
    return "Something went wrong making your figure. Try again, or try a different photo.";
  }

  makeBtn.addEventListener("click", async () => {
    if (OFFLINE) { window.open(LIVE, "_blank", "noopener"); return; }
    if (!photoBlob || working) return;
    working = true; makeBtn.disabled = true; saveBtn.hidden = true;
    busy.hidden = false; busyText.textContent = "Loading the filter…"; say("");
    const framing = document.querySelector('input[name="framing"]:checked').value;
    const prompt = STYLE + " " + FRAMING[framing];
    const token = tokenEl.value.trim() || undefined;
    let lastErr = null;
    try {
      const { Client, handle_file } = await import(GRADIO);
      for (const m of MODELS) {
        try {
          busyText.textContent = m === MODELS[0] ? "Sculpting your figure…" : "Trying the backup filter…";
          const app = await Client.connect(m.space, token ? { token, hf_token: token } : {});
          const res = await app.predict(m.endpoint, m.args(handle_file(photoBlob), prompt));
          const out = Array.isArray(res.data) ? res.data[0] : res.data;
          const url = typeof out === "string" ? out : (out?.url || out?.path);
          if (!url) throw new Error("no image returned");
          const blob = await (await fetch(url)).blob();
          const local = URL.createObjectURL(blob);
          resultImg.src = local; resultImg.hidden = false; sample.hidden = true;
          caption.textContent = "Your TRILLION figure";
          saveBtn.href = local; saveBtn.hidden = false;
          say("Done! Save it, or try another photo or framing.", "ok");
          lastErr = null;
          break;
        } catch (e) {
          lastErr = e; console.warn(m.space, e);
          if (/quota|exceeded|token|unauthor/i.test(String(e?.message || e))) break;  // the backup shares the same limit
        }
      }
    } catch (e) { lastErr = e; }
    if (lastErr) {
      say(friendly(lastErr), "err");
      // Out of free quota: open the token steps right away so the fix is one paste.
      if (/quota|exceeded/i.test(String(lastErr?.message || lastErr))) {
        const box = $("tokenBox"); box.open = true;
        box.scrollIntoView({ behavior: "smooth", block: "center" });
        setTimeout(() => tokenEl.focus({ preventScroll: true }), 400);
      }
    }
    busy.hidden = true; working = false; makeBtn.disabled = false;
  });
})();
