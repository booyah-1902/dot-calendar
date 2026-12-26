// Shows today's real picture. It's a 2-bit BMP, which not every browser can open, so this reads it.
const canvas = document.getElementById("today");
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;

try {
  const answer = await fetch(`/sleep.bmp?${new URLSearchParams({ mode: "year", zone })}`);
  if (!answer.ok) throw new Error(answer.status);
  const bytes = new Uint8Array(await answer.arrayBuffer());
  const start = new DataView(bytes.buffer).getUint32(10, true);
  const { width, height } = canvas;
  const image = new ImageData(width, height);
  const pixels = new Uint32Array(image.data.buffer);
  for (let y = 0; y < height; y++) {
    const row = start + ((height - 1 - y) * width) / 4; // a BMP starts at the bottom
    for (let x = 0; x < width; x++) {
      const grey = ((bytes[row + (x >> 2)] >> (6 - 2 * (x & 3))) & 3) * 0x55;
      pixels[y * width + x] = 0xff000000 | (grey * 0x010101);
    }
  }
  canvas.getContext("2d").putImageData(image, 0, 0);
} catch {
  // Show an example instead, and don't call it today's.
  const example = new Image(480, 800);
  example.src = "/images/year-dark.png";
  example.alt = "A year calendar: one dot for each day";
  canvas.replaceWith(example);
  document.getElementById("live").textContent = "An example from August.";
}
