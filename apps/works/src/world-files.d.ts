// The world's pictures, imported as the URLs the bundler gives them beside the page (images are files to it).
declare module "@sequoia-leaf/world/data/*.png" {
  const url: string;
  export default url;
}
