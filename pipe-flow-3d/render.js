const puppeteer = require('puppeteer');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const ffmpegPath = require('ffmpeg-static');

// Cách dùng:
//   node render.js                 -> render toàn bộ video
//   node render.js --still 6 9.5   -> chỉ xuất ảnh xem thử tại các giây 6 và 9.5
const args = process.argv.slice(2);
const stillIdx = args.indexOf('--still');
const stills = stillIdx >= 0 ? args.slice(stillIdx + 1).map(Number) : null;

(async () => {
    const fps = 30;
    const duration = 12;
    const totalFrames = fps * duration;
    const width = 1080, height = 1920;          // khung dọc 9:16
    const framesDir = path.join(__dirname, 'frames');
    const outDir = path.join(__dirname, 'output');
    if (!fs.existsSync(outDir)) fs.mkdirSync(outDir);

    console.log('Khởi động trình duyệt ẩn...');
    const browser = await puppeteer.launch({
        headless: 'new',
        args: ['--allow-file-access-from-files', '--no-sandbox',
               '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
               '--ignore-gpu-blocklist']
    });
    const page = await browser.newPage();
    await page.setViewport({ width, height, deviceScaleFactor: 1 });
    page.on('pageerror', e => console.error('Lỗi trang:', e.message));
    page.on('console', m => { if (m.type() === 'error') console.error('Console:', m.text()); });

    const htmlPath = `file://${path.join(__dirname, 'templates', 'index.html')}?duration=${duration}`;
    await page.goto(htmlPath, { waitUntil: 'load' });
    await page.waitForFunction(() => window.sceneReady === true && typeof window.setFrameTime === 'function',
        { timeout: 60000 });
    await page.evaluate(() => document.fonts.ready);

    if (stills) {
        for (const t of stills) {
            await page.evaluate((time) => window.setFrameTime(time), t);
            const p = path.join(outDir, `still_${String(t).replace('.', '_')}s.png`);
            const t0 = Date.now();
            await page.screenshot({ path: p });
            console.log(`Ảnh xem thử: ${p} (${Date.now() - t0} ms)`);
        }
        await browser.close();
        return;
    }

    if (fs.existsSync(framesDir)) fs.rmSync(framesDir, { recursive: true, force: true });
    fs.mkdirSync(framesDir);

    console.log(`Bắt đầu Render ${totalFrames} frames (${width}x${height})...`);
    const tStart = Date.now();
    for (let i = 0; i < totalFrames; i++) {
        await page.evaluate((time) => window.setFrameTime(time), i / fps);
        const framePath = path.join(framesDir, `frame_${i.toString().padStart(4, '0')}.png`);
        await page.screenshot({ path: framePath });
        if (i % 30 === 0) {
            const el = (Date.now() - tStart) / 1000;
            console.log(`Đã render ${i}/${totalFrames} frames... (${el.toFixed(0)} s)`);
        }
    }
    await browser.close();

    console.log('Đang ghép thành video MP4...');
    const outputVideo = path.join(outDir, 'simulation.mp4');
    const ffmpegCmd = `"${ffmpegPath}" -y -loglevel error -framerate ${fps} -i "${framesDir}/frame_%04d.png" -c:v libx264 -preset slow -crf 18 -pix_fmt yuv420p -movflags +faststart "${outputVideo}"`;
    try {
        execSync(ffmpegCmd, { stdio: 'inherit' });
        console.log(`\n✅ HOÀN TẤT! Video lưu tại: ${outputVideo}`);
    } catch (error) {
        console.error('Lỗi khi chạy FFmpeg:', error);
    }
})();
