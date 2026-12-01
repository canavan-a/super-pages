// Vite's ?url imports: the asset's URL (a data: URI in a library build).
declare module '*.woff2?url' {
  const url: string;
  export default url;
}
