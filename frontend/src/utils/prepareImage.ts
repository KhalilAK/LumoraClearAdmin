const MAX_SIDE = 1024; // plenty for a phone screen
const MAX_BYTES = 1_000_000; // same limit as the server
const CANT_OPEN = "That file can't be opened. Use a PNG, JPEG, WebP or SVG picture.";

export interface PreparedImage {
  data: string; // base64
  width: number;
  height: number;
}

// Redraws a chosen picture at a sensible size. That also drops anything hidden
// in the file, like where a photo was taken.
export async function prepareImage(file: File): Promise<PreparedImage> {
  const url = URL.createObjectURL(file);
  try {
    const picture = new Image();
    picture.src = url;
    await picture.decode().catch(() => {
      throw new Error(CANT_OPEN);
    });
    const longest = Math.max(picture.naturalWidth, picture.naturalHeight);
    if (!longest) throw new Error(CANT_OPEN);

    // Vector logos stay sharp when made bigger; photos don't.
    let scale = file.type === "image/svg+xml" ? MAX_SIDE / longest : Math.min(1, MAX_SIDE / longest);
    for (;;) {
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(picture.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(picture.naturalHeight * scale));
      const context = canvas.getContext("2d");
      if (!context) throw new Error(CANT_OPEN);
      context.drawImage(picture, 0, 0, canvas.width, canvas.height);

      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
      let seeThrough = false;
      for (let i = 3; i < pixels.length && !seeThrough; i += 4) seeThrough = pixels[i] < 255;
      const data = canvas.toDataURL(seeThrough ? "image/png" : "image/jpeg", 0.9).split(",")[1];
      if (data.length * 0.75 <= MAX_BYTES) return { data, width: canvas.width, height: canvas.height };
      scale *= 0.75;
    }
  } finally {
    URL.revokeObjectURL(url);
  }
}
