// Narrow runtime interface; avoids introducing Workers globals into Next's DOM types.
declare module "cloudflare:workers" {
  export abstract class WorkerEntrypoint<Env> {
    protected env: Env;
  }
}
