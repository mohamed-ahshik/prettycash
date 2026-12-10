export function isAppReady(fontsLoaded: boolean, fontError: Error | null): boolean {
  return fontsLoaded || fontError !== null;
}
