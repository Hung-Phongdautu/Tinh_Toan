const puppeteer = require('puppeteer');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const ffmpegPath = require('ffmpeg-static');

(async () => {
    const fps = 30;
    const duration = 10;
    const totalFrames = fps * duration;
    const framesDir = path.join(__dirname, 'frames');

    if (fs.existsSync(framesDir)) fs.rmSync(framesDir, { recursive: true, force: true });
    fs.mkdirSync(framesDir);
    if (!fs.existsSync(path.join(__dirname, 'output'))) fs.mkdirSync(path.join(__dirname, 'output'));

    console.log('Khởi động trình duyệt ẩn...');
    const browser = await puppeteer.launch({
        headless: 'new',
        args: ['--allow-file-access-from-files', '--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
    });
    const page = await browser.newPage();
    await page.setViewport({ width: 1920, height: 1080 });

    const htmlPath = `file://${path.join(__dirname, 'templates', 'index.html')}`;
    await page.goto(htmlPath, { waitUntil: 'load' });
    
    page.on('pageerror', e => console.error('Lỗi trang:', e.message));
    // Đợi dữ liệu JSON load xong và main.js đã khởi tạo
    await page.waitForFunction(
        () => typeof window.setFrameTime === 'function' &&
              document.getElementById('video-title').innerText !== 'Đang tải...',
        { timeout: 30000 });

    console.log(`Bắt đầu Render ${totalFrames} frames...`);
    for (let i = 0; i < totalFrames; i++) {
        await page.evaluate((time) => {
            window.setFrameTime(time); 
        }, i / fps);

        const framePath = path.join(framesDir, `frame_${i.toString().padStart(4, '0')}.png`);
        await page.screenshot({ path: framePath });
        if (i % 30 === 0) console.log(`Đã render ${i}/${totalFrames} frames...`);
    }

    await browser.close();

    console.log('Đang ghép thành video MP4...');
    const outputVideo = path.join(__dirname, 'output', 'simulation.mp4');
    const ffmpegCmd = `"${ffmpegPath}" -y -framerate ${fps} -i "${framesDir}/frame_%04d.png" -c:v libx264 -pix_fmt yuv420p "${outputVideo}"`;
    
    try {
        execSync(ffmpegCmd, { stdio: 'inherit' });
        console.log(`\n✅ HOÀN TẤT! Video lưu tại: ${outputVideo}`);
    } catch (error) {
        console.error('Lỗi khi chạy FFmpeg:', error);
    }
})();
