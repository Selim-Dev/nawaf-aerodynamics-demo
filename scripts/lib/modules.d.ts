/** draco3dgltf ships no type declarations; the scripts only pass its modules to glTF-Transform. */
declare module 'draco3dgltf' {
  const draco3d: { createDecoderModule(): Promise<unknown>; createEncoderModule(): Promise<unknown> }
  export default draco3d
}
