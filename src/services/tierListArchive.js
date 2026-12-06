const encoder = new TextEncoder();
const decoder = new TextDecoder();
const maxArchiveBytes = 256 * 1024 * 1024;
const zipEndSignature = 0x06054b50;
const zipCentralSignature = 0x02014b50;
const zipLocalSignature = 0x04034b50;

const mimeTypes = {
  avif: "image/avif",
  bmp: "image/bmp",
  gif: "image/gif",
  ico: "image/x-icon",
  jpeg: "image/jpeg",
  jpg: "image/jpeg",
  png: "image/png",
  svg: "image/svg+xml",
  webp: "image/webp",
};

const crcTable = new Uint32Array(256);
for (let index = 0; index < crcTable.length; index += 1) {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) {
    value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  }
  crcTable[index] = value >>> 0;
}

const crc32 = (bytes) => {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 0xff];
  }
  return (crc ^ 0xffffffff) >>> 0;
};

const concatenate = (parts) => {
  const length = parts.reduce((total, part) => total + part.length, 0);
  const result = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
};

const dosTimestamp = () => {
  const now = new Date();
  const time =
    (now.getHours() << 11) |
    (now.getMinutes() << 5) |
    Math.floor(now.getSeconds() / 2);
  const date =
    ((Math.max(now.getFullYear(), 1980) - 1980) << 9) |
    ((now.getMonth() + 1) << 5) |
    now.getDate();
  return { time, date };
};

const writeZipFile = (name, data, offset, timestamp) => {
  const nameBytes = encoder.encode(name);
  if (nameBytes.length > 0xffff) {
    throw new Error("Un chemin de fichier dépasse la limite ZIP.");
  }
  const checksum = crc32(data);
  const localHeader = new Uint8Array(30 + nameBytes.length);
  const localView = new DataView(localHeader.buffer);
  localView.setUint32(0, zipLocalSignature, true);
  localView.setUint16(4, 20, true);
  localView.setUint16(6, 0x0800, true);
  localView.setUint16(8, 0, true);
  localView.setUint16(10, timestamp.time, true);
  localView.setUint16(12, timestamp.date, true);
  localView.setUint32(14, checksum, true);
  localView.setUint32(18, data.length, true);
  localView.setUint32(22, data.length, true);
  localView.setUint16(26, nameBytes.length, true);
  localView.setUint16(28, 0, true);
  localHeader.set(nameBytes, 30);

  const centralHeader = new Uint8Array(46 + nameBytes.length);
  const centralView = new DataView(centralHeader.buffer);
  centralView.setUint32(0, zipCentralSignature, true);
  centralView.setUint16(4, 0x0314, true);
  centralView.setUint16(6, 20, true);
  centralView.setUint16(8, 0x0800, true);
  centralView.setUint16(10, 0, true);
  centralView.setUint16(12, timestamp.time, true);
  centralView.setUint16(14, timestamp.date, true);
  centralView.setUint32(16, checksum, true);
  centralView.setUint32(20, data.length, true);
  centralView.setUint32(24, data.length, true);
  centralView.setUint16(28, nameBytes.length, true);
  centralView.setUint16(30, 0, true);
  centralView.setUint16(32, 0, true);
  centralView.setUint16(34, 0, true);
  centralView.setUint16(36, 0, true);
  centralView.setUint32(38, 0, true);
  centralView.setUint32(42, offset, true);
  centralHeader.set(nameBytes, 46);

  return { localHeader, centralHeader };
};

export async function createTierListZip(manifest, images) {
  const files = [
    {
      name: "tiers_json.txt",
      data: encoder.encode(JSON.stringify(manifest, null, 2)),
    },
  ];

  for (const image of images) {
    files.push({
      name: image.path,
      data: new Uint8Array(await image.blob.arrayBuffer()),
    });
  }

  if (files.length > 0xffff) {
    throw new Error("Cette liste contient trop de fichiers pour une archive ZIP standard.");
  }

  const timestamp = dosTimestamp();
  const localParts = [];
  const centralParts = [];
  let localOffset = 0;
  let totalSize = 0;

  for (const file of files) {
    if (file.data.length > 0xffffffff) {
      throw new Error("Une image dépasse la taille maximale d'une archive ZIP.");
    }
    totalSize += file.data.length;
    if (totalSize > maxArchiveBytes) {
      throw new Error("L'archive dépasse la taille maximale autorisée.");
    }

    const record = writeZipFile(file.name, file.data, localOffset, timestamp);
    localParts.push(record.localHeader, file.data);
    centralParts.push(record.centralHeader);
    localOffset += record.localHeader.length + file.data.length;
  }

  const centralDirectory = concatenate(centralParts);
  if (
    files.length > 0xffff ||
    localOffset > 0xffffffff ||
    centralDirectory.length > 0xffffffff
  ) {
    throw new Error("Cette liste est trop volumineuse pour une archive ZIP standard.");
  }

  const endRecord = new Uint8Array(22);
  const endView = new DataView(endRecord.buffer);
  endView.setUint32(0, zipEndSignature, true);
  endView.setUint16(4, 0, true);
  endView.setUint16(6, 0, true);
  endView.setUint16(8, files.length, true);
  endView.setUint16(10, files.length, true);
  endView.setUint32(12, centralDirectory.length, true);
  endView.setUint32(16, localOffset, true);
  endView.setUint16(20, 0, true);

  return new Blob([...localParts, centralDirectory, endRecord], {
    type: "application/zip",
  });
}

const ensureRange = (offset, length, limit) => {
  if (offset < 0 || length < 0 || offset + length > limit) {
    throw new Error("L'archive ZIP est tronquée ou invalide.");
  }
};

const safeArchivePath = (base, reference) => {
  const normalizedReference = reference.replace(/\\/g, "/");
  if (
    normalizedReference.startsWith("/") ||
    /^[a-z]:/i.test(normalizedReference) ||
    /^[a-z][a-z\d+.-]*:/i.test(normalizedReference) ||
    normalizedReference.includes("\0")
  ) {
    return null;
  }

  const segments = base ? base.split("/") : [];
  for (const segment of normalizedReference.split("/")) {
    if (!segment || segment === ".") continue;
    if (segment === "..") {
      if (segments.length === 0) return null;
      segments.pop();
    } else {
      segments.push(segment);
    }
  }
  return segments.join("/");
};

const findEndRecord = (bytes, view) => {
  const minimumOffset = Math.max(0, bytes.length - 22 - 0xffff);
  for (let offset = bytes.length - 22; offset >= minimumOffset; offset -= 1) {
    if (
      view.getUint32(offset, true) === zipEndSignature &&
      offset + 22 + view.getUint16(offset + 20, true) === bytes.length
    ) {
      return offset;
    }
  }
  throw new Error("Aucun index ZIP valide n'a été trouvé dans le fichier.");
};

const inflateRaw = async (data) => {
  if (typeof DecompressionStream !== "function") {
    throw new Error("Ce navigateur ne prend pas en charge les archives ZIP compressées.");
  }
  try {
    const stream = new Blob([data])
      .stream()
      .pipeThrough(new DecompressionStream("deflate-raw"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch (error) {
    if (error instanceof Error) {
      throw new Error(`Impossible de décompresser une entrée ZIP : ${error.message}`);
    }
    throw error;
  }
};

const normalizeEntryName = (name) => {
  const normalized = name.replace(/\\/g, "/");
  if (
    normalized.startsWith("/") ||
    /^[a-z]:/i.test(normalized) ||
    normalized.includes("\0")
  ) {
    throw new Error("L'archive contient un chemin de fichier interdit.");
  }
  const parts = normalized.split("/").filter((part) => part && part !== ".");
  if (parts.includes("..")) {
    throw new Error("L'archive contient un chemin de fichier interdit.");
  }
  return { path: parts.join("/"), isDirectory: normalized.endsWith("/") };
};

const readZipEntries = async (file) => {
  if (file.size > maxArchiveBytes) {
    throw new Error("L'archive dépasse la taille maximale autorisée.");
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const view = new DataView(bytes.buffer);
  const endOffset = findEndRecord(bytes, view);
  const diskNumber = view.getUint16(endOffset + 4, true);
  const centralDisk = view.getUint16(endOffset + 6, true);
  const entriesOnDisk = view.getUint16(endOffset + 8, true);
  const entryCount = view.getUint16(endOffset + 10, true);
  const centralSize = view.getUint32(endOffset + 12, true);
  const centralOffset = view.getUint32(endOffset + 16, true);

  if (
    diskNumber !== 0 ||
    centralDisk !== 0 ||
    entriesOnDisk !== entryCount ||
    entryCount === 0xffff ||
    centralSize === 0xffffffff ||
    centralOffset === 0xffffffff
  ) {
    throw new Error("Les archives ZIP multi-disques ou ZIP64 ne sont pas prises en charge.");
  }
  if (entryCount > 0x4000) {
    throw new Error("L'archive contient trop de fichiers.");
  }
  ensureRange(centralOffset, centralSize, endOffset);

  const entries = new Map();
  let centralCursor = centralOffset;
  let totalUncompressedSize = 0;

  for (let index = 0; index < entryCount; index += 1) {
    ensureRange(centralCursor, 46, centralOffset + centralSize);
    if (view.getUint32(centralCursor, true) !== zipCentralSignature) {
      throw new Error("L'index de l'archive ZIP est invalide.");
    }

    const flags = view.getUint16(centralCursor + 8, true);
    const method = view.getUint16(centralCursor + 10, true);
    const expectedCrc = view.getUint32(centralCursor + 16, true);
    const compressedSize = view.getUint32(centralCursor + 20, true);
    const uncompressedSize = view.getUint32(centralCursor + 24, true);
    const nameLength = view.getUint16(centralCursor + 28, true);
    const extraLength = view.getUint16(centralCursor + 30, true);
    const commentLength = view.getUint16(centralCursor + 32, true);
    const diskStart = view.getUint16(centralCursor + 34, true);
    const localOffset = view.getUint32(centralCursor + 42, true);
    const entryLength = 46 + nameLength + extraLength + commentLength;
    ensureRange(centralCursor, entryLength, centralOffset + centralSize);

    if ((flags & 1) !== 0 || diskStart !== 0) {
      throw new Error("Les fichiers chiffrés ou multi-disques ne sont pas pris en charge.");
    }
    if (uncompressedSize > maxArchiveBytes) {
      throw new Error("Un fichier de l'archive dépasse la taille maximale autorisée.");
    }
    totalUncompressedSize += uncompressedSize;
    if (totalUncompressedSize > maxArchiveBytes) {
      throw new Error("Le contenu décompressé dépasse la taille maximale autorisée.");
    }

    const rawName = decoder.decode(
      bytes.subarray(centralCursor + 46, centralCursor + 46 + nameLength),
    );
    const { path, isDirectory } = normalizeEntryName(rawName);

    if (!isDirectory) {
      if (entries.has(path)) {
        throw new Error("L'archive contient des chemins de fichiers en double.");
      }
      ensureRange(localOffset, 30, bytes.length);
      if (view.getUint32(localOffset, true) !== zipLocalSignature) {
        throw new Error("Un en-tête de fichier ZIP est invalide.");
      }
      const localNameLength = view.getUint16(localOffset + 26, true);
      const localExtraLength = view.getUint16(localOffset + 28, true);
      const dataOffset = localOffset + 30 + localNameLength + localExtraLength;
      ensureRange(dataOffset, compressedSize, bytes.length);

      const compressedData = bytes.slice(dataOffset, dataOffset + compressedSize);
      let data;
      if (method === 0) {
        data = compressedData;
      } else if (method === 8) {
        data = await inflateRaw(compressedData);
      } else {
        throw new Error(`La méthode de compression ZIP ${method} n'est pas prise en charge.`);
      }
      if (data.length !== uncompressedSize || crc32(data) !== expectedCrc) {
        throw new Error(`Le contenu de « ${path} » est incomplet ou corrompu.`);
      }
      entries.set(path, data);
    }

    centralCursor += entryLength;
  }
  return entries;
};

const imageMimeType = (path) => {
  const extension = path.split(".").pop()?.toLowerCase() ?? "";
  return mimeTypes[extension] ?? "";
};

export async function readTierListZip(file) {
  const entries = await readZipEntries(file);
  const manifestPath = [...entries.keys()].find((path) => {
    const name = path.split("/").pop()?.toLowerCase();
    return name === "tiers_json.txt" || name === "tiers_json.json";
  });
  if (!manifestPath) {
    throw new Error("Le fichier tiers_json.txt est absent de l'archive.");
  }

  let manifest;
  try {
    manifest = JSON.parse(decoder.decode(entries.get(manifestPath)));
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error("Le JSON tiers_json.txt est invalide.");
    }
    throw error;
  }

  if (
    !manifest ||
    typeof manifest !== "object" ||
    (manifest.rangs !== undefined && !Array.isArray(manifest.rangs)) ||
    !Array.isArray(manifest.url)
  ) {
    throw new Error(
      "Le JSON doit contenir la liste « url » et une liste « rangs » valide si elle est présente.",
    );
  }

  const tierNames = (manifest.rangs ?? []).map((name) =>
    typeof name === "string" ? name.trim() : "",
  );
  if (tierNames.some((name) => !name)) {
    throw new Error("Chaque rang du JSON doit avoir un nom.");
  }
  if (
    new Set(tierNames.map((name) => name.toLocaleLowerCase("fr"))).size !==
    tierNames.length
  ) {
    throw new Error("Le JSON contient des noms de rang en double.");
  }

  const manifestDirectory = manifestPath.includes("/")
    ? manifestPath.slice(0, manifestPath.lastIndexOf("/"))
    : "";
  const cards = manifest.url.map((item, index) => {
    if (!item || typeof item !== "object" || typeof item.url !== "string") {
      throw new Error(`L'image ${index + 1} n'a pas de chemin local valide.`);
    }
    const directPath = safeArchivePath("", item.url);
    const relativePath = safeArchivePath(manifestDirectory, item.url);
    const imagePath = [directPath, relativePath].find(
      (path) => path && entries.has(path),
    );
    if (!imagePath) {
      throw new Error(`Le fichier image « ${item.url} » est absent de l'archive.`);
    }

    const mimeType = imageMimeType(imagePath);
    if (!mimeType) {
      throw new Error(`Le format de l'image « ${imagePath} » n'est pas pris en charge.`);
    }
    const tierName =
      typeof item.rang === "string" && item.rang.trim() ? item.rang.trim() : null;
    if (tierName && !tierNames.includes(tierName)) {
      throw new Error(`Le rang « ${tierName} » de l'image ${index + 1} est inconnu.`);
    }

    const fileName = imagePath.split("/").pop();
    const alt =
      typeof item.titre === "string" && item.titre.trim()
        ? item.titre.trim()
        : fileName;
    return {
      alt,
      fileName,
      tierName,
      imageBlob: new Blob([entries.get(imagePath)], { type: mimeType }),
    };
  });

  const title =
    typeof manifest.title === "string" && manifest.title.trim()
      ? manifest.title.trim()
      : typeof manifest.titre === "string" && manifest.titre.trim()
        ? manifest.titre.trim()
        : "Sins List";

  return { title, tierNames, cards };
}
