export interface PermissionDeps {
  allowed: () => Promise<boolean>
  openSettings: () => Promise<void>
}
