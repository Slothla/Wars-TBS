// 把一份数据压成一串字，好复制好粘贴。棋谱和地图的分享码都走这里
const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
export async function squeeze(data) { const b = await pipe(new TextEncoder().encode(JSON.stringify(data)), new CompressionStream('deflate-raw')); let s = ''; for (const x of b) s += String.fromCharCode(x); return btoa(s); }
export async function stretch(text) { const s = atob(text.replace(/[^A-Za-z0-9+/=]/g, '')); return JSON.parse(new TextDecoder().decode(await pipe(Uint8Array.from(s, c => c.charCodeAt(0)), new DecompressionStream('deflate-raw')))); }
