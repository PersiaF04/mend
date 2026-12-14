/** Percentage of pixels that differ between two PNG screenshots (per-channel delta > 32), compared over the
 * overlap; any area only one shot has counts as different. Runs in the browser's canvas, so the gate needs no image library. */
export async function diffPercent(page, a, b) {
  const url = (buf) => `data:image/png;base64,${buf.toString("base64")}`;
  return page.evaluate(async ([a, b]) => {
    const load = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
    const [ia, ib] = await Promise.all([load(a), load(b)]);
    const w = Math.min(ia.width, ib.width), h = Math.min(ia.height, ib.height);
    const px = (img) => { const c = new OffscreenCanvas(w, h), x = c.getContext("2d"); x.drawImage(img, 0, 0); return x.getImageData(0, 0, w, h).data; };
    const [da, db] = [px(ia), px(ib)];
    let diff = 0;
    for (let i = 0; i < da.length; i += 4)
      if (Math.abs(da[i] - db[i]) > 32 || Math.abs(da[i + 1] - db[i + 1]) > 32 || Math.abs(da[i + 2] - db[i + 2]) > 32) diff++;
    const all = Math.max(ia.width, ib.width) * Math.max(ia.height, ib.height); // area outside the overlap counts as different
    return Math.round(((diff + all - w * h) / all) * 1000) / 10;
  }, [url(a), url(b)]);
}
