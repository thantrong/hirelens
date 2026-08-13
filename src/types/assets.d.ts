// Type cho asset imports (Next.js: ?url tra ve string URL cua file tinh).
declare module "*?url" {
  const src: string;
  export default src;
}
