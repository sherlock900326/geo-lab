import { connect } from 'node:net';

// 这台机器需要本地代理才能连上 Google，而 Node 不读系统代理设置。
// 需要同时满足两件事：环境变量里有代理地址，且进程以 --use-env-proxy 启动。
// 本模块负责探测端口并在缺少启动参数时重启自身。
const PORTS = [7897, 7890, 1087, 8080, 10809];

function probe(port, timeout = 300) {
  return new Promise(resolve => {
    const socket = connect({ host: '127.0.0.1', port });
    const done = ok => { socket.destroy(); resolve(ok); };
    socket.setTimeout(timeout);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
  });
}

export async function detectProxy() {
  const explicit = process.env.HTTPS_PROXY ?? process.env.https_proxy;
  if (explicit) return explicit;
  for (const port of PORTS) if (await probe(port)) return `http://127.0.0.1:${port}`;
  return null;
}

export const proxyActive = () =>
  process.execArgv.includes('--use-env-proxy')
  || (process.env.NODE_OPTIONS ?? '').includes('--use-env-proxy');
