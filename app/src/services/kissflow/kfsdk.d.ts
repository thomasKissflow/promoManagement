// The package ships types its "exports" map does not resolve; the transport uses its own typed facade (transport-sdk.ts).
declare module "@kissflow/lowcode-client-sdk" {
  const sdk: { initialize(): Promise<unknown> };
  export default sdk;
}
