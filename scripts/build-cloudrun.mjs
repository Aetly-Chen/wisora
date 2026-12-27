#!/usr/bin/env node
/**
 * 打包 Wisora 全栈单服务产出，专用于 Google Cloud Run / Antigravity Apps Starter Tier
 * （预构建直传 `--no-build` 模式，Node.js 22/24）。
 *
 * 产出目录：`<仓库根>/deploy/cloudrun`
 * - dist/src/     NestJS 后端编译产物（含 Prisma 生成客户端）
 * - public/       Vite 前端静态构建产物（由 NestJS 同域托管）
 * - prisma/       Prisma schema 与 migrations（便于部署后执行迁移）
 * - node_modules/ 扁平纯生产依赖（规避 pnpm 符号链接直传失效问题）
 * - start.cjs     统一启动入口（默认 NODE_ENV=production、PORT=8080）
 * - .gcloudignore 明确保留 node_modules/、dist/、public/
 *
 * 用法：
 *   node scripts/build-cloudrun.mjs
 *   node scripts/build-cloudrun.mjs --skip-install   # 若仅本地测试且已装好依赖
 */

import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const FRONTEND_DIR = path.join(ROOT_DIR, 'frontend');
const BACKEND_DIR = path.join(ROOT_DIR, 'backend');
const DEPLOY_DIR = path.join(ROOT_DIR, 'deploy', 'cloudrun');

const skipInstall = process.argv.includes('--skip-install');

/** 执行子进程命令，失败时立即退出并打印上下文 */
function run(command, args, cwd, env = process.env) {
  const display = `${command} ${args.join(' ')}`;
  console.log(`\n==> [${path.relative(ROOT_DIR, cwd) || '.'}] ${display}`);
  const result = spawnSync(command, args, {
    cwd,
    env,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (result.status !== 0) {
    throw new Error(`命令执行失败 (exit ${result.status ?? 'unknown'}): ${display}`);
  }
}

/**
 * 递归复制目录或文件。
 * 不使用 fs.cpSync：Node 22 在 Windows 非 ASCII 路径下调用 fs.cpSync 会异常退出。
 */
function copyRecursiveSync(src, dest) {
  const stat = statSync(src);
  if (stat.isDirectory()) {
    mkdirSync(dest, { recursive: true });
    for (const entry of readdirSync(src, { withFileTypes: true })) {
      copyRecursiveSync(path.join(src, entry.name), path.join(dest, entry.name));
    }
    return;
  }
  mkdirSync(path.dirname(dest), { recursive: true });
  copyFileSync(src, dest);
}

/** 检测 pnpm 是否可用（优先 pnpm，其次 corepack pnpm） */
function resolvePnpmCommand() {
  const probe = spawnSync('pnpm', ['--version'], {
    stdio: 'ignore',
    shell: process.platform === 'win32',
  });
  if (probe.status === 0) {
    return { cmd: 'pnpm', prefixArgs: [] };
  }
  return { cmd: 'corepack', prefixArgs: ['pnpm'] };
}

function main() {
  const pnpm = resolvePnpmCommand();

  // 1. 若云端干净环境缺少依赖，自动安装前后端依赖
  if (!skipInstall) {
    if (!existsSync(path.join(FRONTEND_DIR, 'node_modules'))) {
      run(pnpm.cmd, [...pnpm.prefixArgs, 'install', '--frozen-lockfile'], FRONTEND_DIR);
    }
    if (!existsSync(path.join(BACKEND_DIR, 'node_modules'))) {
      run(pnpm.cmd, [...pnpm.prefixArgs, 'install', '--frozen-lockfile'], BACKEND_DIR);
    }
  }

  // 2. 构建前端生产包（单服务同域默认走 /api，支持通过 VITE_BASE_API 覆盖）
  const frontendEnv = {
    ...process.env,
    VITE_BASE_API: process.env.VITE_BASE_API || '/api',
  };
  run(pnpm.cmd, [...pnpm.prefixArgs, 'build'], FRONTEND_DIR, frontendEnv);

  // 3. 生成 Prisma Client 并干净构建后端（同时清理 tsbuildinfo，避免增量缓存跳过产出）
  run(pnpm.cmd, [...pnpm.prefixArgs, 'exec', 'prisma', 'generate'], BACKEND_DIR);
  const backendDistSrc = path.join(BACKEND_DIR, 'dist', 'src');
  for (const stalePath of [
    backendDistSrc,
    path.join(BACKEND_DIR, 'dist', 'tsconfig.build.tsbuildinfo'),
    path.join(BACKEND_DIR, 'dist', 'tsconfig.tsbuildinfo'),
  ]) {
    if (existsSync(stalePath)) {
      rmSync(stalePath, { recursive: true, force: true });
    }
  }
  run(pnpm.cmd, [...pnpm.prefixArgs, 'build'], BACKEND_DIR);

  // 4. 组装 deploy/cloudrun 目录
  console.log(`\n==> 组装 Cloud Run 部署包：${path.relative(ROOT_DIR, DEPLOY_DIR)}`);
  rmSync(DEPLOY_DIR, { recursive: true, force: true });
  mkdirSync(path.join(DEPLOY_DIR, 'dist'), { recursive: true });

  copyRecursiveSync(backendDistSrc, path.join(DEPLOY_DIR, 'dist', 'src'));
  copyRecursiveSync(
    path.join(FRONTEND_DIR, 'dist'),
    path.join(DEPLOY_DIR, 'public'),
  );
  copyRecursiveSync(
    path.join(BACKEND_DIR, 'prisma'),
    path.join(DEPLOY_DIR, 'prisma'),
  );
  if (existsSync(path.join(BACKEND_DIR, 'prisma.config.ts'))) {
    copyRecursiveSync(
      path.join(BACKEND_DIR, 'prisma.config.ts'),
      path.join(DEPLOY_DIR, 'prisma.config.ts'),
    );
  }

  // 5. 生成精简生产 package.json（确保 Cloud Run 识别 start 脚本与 Node.js 运行时）
  const backendPkg = JSON.parse(
    readFileSync(path.join(BACKEND_DIR, 'package.json'), 'utf8'),
  );
  const deployPkg = {
    name: 'wisora-cloudrun',
    version: backendPkg.version ?? '0.0.1',
    private: true,
    engines: {
      node: '>=22.0.0',
    },
    scripts: {
      start: 'node start.cjs',
      'prisma:migrate': 'prisma migrate deploy',
    },
    dependencies: backendPkg.dependencies ?? {},
  };
  writeFileSync(
    path.join(DEPLOY_DIR, 'package.json'),
    `${JSON.stringify(deployPkg, null, 2)}\n`,
    'utf8',
  );

  // 6. 写入统一入口脚本 start.cjs（兜底 NODE_ENV / PORT / FRONTEND_DIST_DIR / UPLOAD_DIR）
  const startScript = `'use strict';
const path = require('node:path');

process.env.NODE_ENV = process.env.NODE_ENV || 'production';
process.env.PORT = process.env.PORT || '8080';
process.env.FRONTEND_DIST_DIR =
  process.env.FRONTEND_DIST_DIR || path.resolve(__dirname, 'public');
// Cloud Run 仅 /tmp 可写，未显式配置 UPLOAD_DIR 时默认落盘到 /tmp/wisora-uploads
if (!process.env.UPLOAD_DIR && process.env.K_SERVICE) {
  process.env.UPLOAD_DIR = '/tmp/wisora-uploads';
}

require('./dist/src/main.js');
`;
  writeFileSync(path.join(DEPLOY_DIR, 'start.cjs'), startScript, 'utf8');

  // 7. 写入 .npmrc 与 .gcloudignore
  // 使用 hoisted + copy 生成完全扁平无符号链接的生产 node_modules，
  // 既能秒级复用 pnpm 本地 store，又避免 Cloud Run --no-build 直传丢失软链接。
  writeFileSync(
    path.join(DEPLOY_DIR, '.npmrc'),
    'node-linker=hoisted\npackage-import-method=copy\n',
    'utf8',
  );
  if (existsSync(path.join(BACKEND_DIR, 'pnpm-lock.yaml'))) {
    copyRecursiveSync(
      path.join(BACKEND_DIR, 'pnpm-lock.yaml'),
      path.join(DEPLOY_DIR, 'pnpm-lock.yaml'),
    );
  }

  // Starter Tier --no-build 必须保留 node_modules/、dist/、public/
  const gcloudIgnore = `# Cloud Run Starter Tier (--no-build) 上传忽略清单
# 注意：绝不能忽略 node_modules/、dist/、public/
.git
.gitignore
.npmrc
.env
.env.*
*.log
uploads/
`;
  writeFileSync(path.join(DEPLOY_DIR, '.gcloudignore'), gcloudIgnore, 'utf8');

  // 8. 在 deploy/cloudrun 安装扁平无软链接的纯生产依赖（优先复用本地 pnpm store）
  run(
    pnpm.cmd,
    [...pnpm.prefixArgs, 'install', '--prod', '--prefer-offline'],
    DEPLOY_DIR,
  );

  // 9. 产物完整性校验
  const requiredPaths = [
    path.join(DEPLOY_DIR, 'start.cjs'),
    path.join(DEPLOY_DIR, 'dist', 'src', 'main.js'),
    path.join(DEPLOY_DIR, 'public', 'index.html'),
    path.join(DEPLOY_DIR, 'node_modules'),
  ];
  for (const target of requiredPaths) {
    if (!existsSync(target)) {
      throw new Error(`打包校验失败，缺少必需产物：${target}`);
    }
  }

  console.log('\n✅ Cloud Run 单服务部署包构建完成！');
  console.log(`   输出目录：${DEPLOY_DIR}`);
  console.log('   本地冒烟测试：cd deploy/cloudrun && node start.cjs');
}

main();
