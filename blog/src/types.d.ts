declare module '*?raw' {
  const content: string;
  export default content;
}

interface Window {
  MiniPlayer?: {
    play(entry: { src: string; key?: string; title?: string; kind?: string }): void;
    isPlaying?(): boolean;
  };
}
