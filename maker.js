// "Make your own figure": photo -> TRILLION 3D caricature, using free Hugging Face image-edit Spaces.
// Each visitor uses their own free daily GPU quota (or their own HF token). No keys live in this file.
(() => {
  const GRADIO = "https://cdn.jsdelivr.net/npm/@gradio/client@2.7.2/+esm";
  // Image 1 = the visitor's photo, image 2 = the TRILLION style reference (assets/style-sample.webp).
  // The two reference-aware models go first; Kontext (text only, no reference) is the last fallback.
  // Fast 4-step models fit the free GPU limit; the full-size ones (Qwen-Image-Edit-2509: 600 s) do not.
  // Signed-out visitors get very few runs on the reference models, so a free HF token matters here.
  const SIZE = { portrait: [768, 1024], full: [704, 1024] };
  const gallery = (...imgs) => imgs.map(image => ({ image, caption: null }));
  const MODELS = [
    { space: "linoyts/Qwen-Image-Edit-2511-Fast", endpoint: "/infer", usesRef: true,
      args: (img, ref, prompt, [w, h]) => ({ images: gallery(img, ref), prompt, seed: 0, randomize_seed: true,
        true_guidance_scale: 1, num_inference_steps: 4, width: w, height: h, rewrite_prompt: false }) },
    { space: "black-forest-labs/FLUX.2-klein-9B", endpoint: "/generate", usesRef: true,
      args: (img, ref, prompt, [w, h]) => ({ prompt, input_images: gallery(img, ref), mode_choice: "Distilled (4 steps)", seed: 0,
        randomize_seed: true, width: w, height: h, num_inference_steps: 4, guidance_scale: 1, prompt_upsampling: false }) },
    { space: "multimodalart/FLUX.2-dev-turbo", endpoint: "/infer", usesRef: true,
      args: (img, ref, prompt, [w, h]) => ({ prompt, input_images: gallery(img, ref), seed: 0, randomize_seed: true,
        width: w, height: h, num_inference_steps: 8, guidance_scale: 2.5, prompt_upsampling: false, use_turbo: true }) },
    { space: "black-forest-labs/FLUX.1-Kontext-Dev", endpoint: "/infer", usesRef: false,
      args: (img, ref, prompt) => ({ input_image: img, prompt, seed: 0, randomize_seed: true, guidance_scale: 3.5, steps: 28 }) },
  ];

  // The TRILLION look is three things: a big head, big glossy eyes and soft vinyl skin.
  // Everything that makes the person who they are stays exactly as in their photo.
  const KEEP = "Keep the person instantly recognisable: their exact face shape and features, their exact skin tone and complexion " +
    "(do not lighten or darken it), their own hairstyle and hairline, facial hair or none, glasses or none, their clothing with its colours, " +
    "textures and layers, every piece of jewellery and accessory such as chains, rings and watches, and their pose.";
  const PROMPT_REF = [
    "Image 1 (the first picture) is a photo of a person. Image 2 (the second picture) is a style reference.",
    "Recreate the person from image 1 as a 3D CGI collectible figure in exactly the art style of image 2:",
    "the same premium Pixar-like render quality, a strongly oversized head, big round glossy eyes with bright catchlights in the person's own eye colour,",
    "smooth soft vinyl skin with a gentle glow and no pores, the same soft studio lighting and the same plain very light grey seamless background.",
    KEEP,
    "Take nothing from image 2 except its art style: not its face, hair, beard, glasses, jacket, text, pose or expression.",
  ].join(" ");
  const PROMPT_TEXT = [
    "Turn the person in this photo into a premium 3D CGI collectible vinyl figure in a Pixar-like style,",
    "with a strongly oversized head, big round glossy eyes with bright catchlights in their own eye colour, and smooth soft vinyl skin with no pores.",
    KEEP,
    "Soft diffused studio lighting, plain seamless very light grey background, high quality 3D render.",
  ].join(" ");
  const FRAMING = {
    portrait: "Frame it as a centred head-and-shoulders portrait.",
    full: "Show the whole figure standing, the head about a third of the total height, feet visible, centred.",
  };
  // Find the first image URL anywhere in a Gradio result (plain image or gallery).
  const findUrl = v => {
    if (!v) return null;
    if (typeof v === "string") return /^(https?:|blob:|data:)/.test(v) ? v : null;
    if (Array.isArray(v)) { for (const x of v) { const u = findUrl(x); if (u) return u; } return null; }
    if (typeof v === "object") return v.url || findUrl(v.image) || (v.path && /^https?:/.test(v.path) ? v.path : null);
    return null;
  };
  let refBlob = null;
  const getRef = async () => refBlob || (refBlob = await (await fetch("assets/style-sample.webp")).blob());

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
    const token = tokenEl.value.trim() || undefined;
    let lastErr = null;
    try {
      const { Client, handle_file } = await import(GRADIO);
      const ref = await getRef();
      for (const [i, m] of MODELS.entries()) {
        try {
          busyText.textContent = i === 0 ? "Sculpting your figure…" : `Trying backup filter ${i}…`;
          const prompt = (m.usesRef ? PROMPT_REF : PROMPT_TEXT) + " " + FRAMING[framing];
          const app = await Client.connect(m.space, token ? { token, hf_token: token } : {});
          const res = await app.predict(m.endpoint, m.args(handle_file(photoBlob), handle_file(ref), prompt, SIZE[framing]));
          const url = findUrl(res.data);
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
          const msg = String(e?.message || e);
          if (!/exceeded/i.test(msg) && /invalid.*token|token.*invalid|unauthori[sz]ed|\b401\b|\b403\b/i.test(msg)) break;  // a bad token fails everywhere
          // other errors (busy, too long for the free tier, not enough quota left for this model) try the next, lighter one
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
