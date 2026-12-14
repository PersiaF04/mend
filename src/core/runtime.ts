/** The Node major version Mend needs: 22.18+ runs .ts files directly (type stripping). */
export const MIN_NODE_MAJOR = 22;

export function nodeMajor(version: string = process.versions.node): number {
  return Number(version.split(".")[0]);
}
