'use strict';

const { execFile } = require('node:child_process');
const path = require('node:path');
const { promisify } = require('node:util');
const { createLanDropServer, getLanAddresses } = require('./src/app');
const { readConfig } = require('./src/config');

const execFileAsync = promisify(execFile);

function readPort() {
  const portArgument = process.argv.find((argument) => argument.startsWith('--port='));
  const value = portArgument?.slice('--port='.length) || process.env.PORT || '8787';
  const port = Number.parseInt(value, 10);

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid port: ${value}`);
  }

  return port;
}

async function selectBrowserAddress(addresses, port) {
  if (addresses.length <= 1) return addresses[0];

  // Prefer a physical adapter, then an adapter with a default gateway.
  const command = [
    'Get-NetIPConfiguration |',
    "Where-Object { $_.NetAdapter.Status -eq 'Up' -and $_.IPv4Address } |",
    'Sort-Object @{Expression={-not $_.NetAdapter.HardwareInterface}},',
    '@{Expression={-not $_.IPv4DefaultGateway}},',
    '@{Expression={$_.NetIPv4Interface.InterfaceMetric}} |',
    'ForEach-Object { $_.IPv4Address.IPAddress }',
  ].join(' ');
  try {
    const { stdout } = await execFileAsync('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-Command', command,
    ], { windowsHide: true, timeout: 15000 });
    const preferred = stdout.trim().split(/\s+/).map((ip) => `http://${ip}:${port}`);
    return preferred.find((address) => addresses.includes(address));
  } catch {
    return undefined;
  }
}

async function main() {
  const config = await readConfig();
  const port = readPort();
  const dataDir = process.env.LANDROP_DATA_DIR
    ? path.resolve(process.env.LANDROP_DATA_DIR)
    : path.join(__dirname, 'data');

  const app = await createLanDropServer({
    port,
    host: process.env.HOST || '0.0.0.0',
    dataDir,
    dailyMessageLimit: config.dailyMessageLimit,
    maxUploadMB: config.maxUploadMB,
    chatHistoryLimit: config.chatHistoryLimit,
    chatStorage: config.chatStorage,
    redis: config.redis,
    trustLoopbackProxy: process.env.LANDROP_TRUST_PROXY === 'loopback',
  });

  const listener = await app.start();

  const addresses = getLanAddresses(port).filter((address) => (
    listener.address === '0.0.0.0' || listener.address === '::'
    || address === `http://${listener.address}:${port}`
  ));
  console.log('');
  console.log('  阅后即焚已启动');
  const localUrl = `http://127.0.0.1:${port}`;
  console.log('  本机访问:  ' + localUrl);
  for (const address of addresses) {
    console.log('  局域网访问: ' + address);
  }
  console.log('  文件目录:  ' + path.join(dataDir, 'uploads'));
  console.log(`  单文件上限: ${config.maxUploadMB} MB`);
  console.log('  每日发送:  ' + (config.dailyMessageLimit === 0
    ? '不限'
    : `每设备 ${config.dailyMessageLimit} 条（文字、文件和图片合计）`));
  console.log(`  聊天记录:  仅保留最近 ${config.chatHistoryLimit} 条`);
  console.log(`  聊天存储:  ${config.chatStorage === 'redis' ? 'Redis' : 'JSON 文件'}`);
  console.log('');
  console.log('  按 Ctrl+C 停止服务。');

  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    console.log('\n正在停止阅后即焚...');
    await app.stop();
    process.exit(0);
  };

  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);

  if (process.platform === 'win32' && process.argv.includes('--open-browser')) {
    const browserUrl = await selectBrowserAddress(addresses, port);
    if (stopping) return;
    if (!browserUrl) {
      console.log('  未能确定可用的局域网地址，请手动访问上方显示的地址。');
      return;
    }
    // START treats its first quoted argument as a window title.
    execFile('cmd.exe', ['/d', '/c', 'start', '""', browserUrl], {
      windowsHide: true,
      windowsVerbatimArguments: true,
    }, (error) => {
      if (error) console.error('无法自动打开浏览器，请手动访问:', browserUrl);
    });
  }
}

main().catch((error) => {
  console.error('阅后即焚启动失败:', error.message);
  process.exitCode = 1;
});
