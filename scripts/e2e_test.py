from pathlib import Path
from tempfile import TemporaryDirectory
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from zipfile import ZipFile

from PIL import Image, PngImagePlugin
from playwright.sync_api import sync_playwright
from pypdf import PdfReader
from reportlab.pdfgen import canvas


ROOT = Path(__file__).resolve().parents[1]
def create_fixtures(folder: Path) -> tuple[Path, Path]:
    png_path = folder / "location-photo.png"
    png_info = PngImagePlugin.PngInfo()
    png_info.add_text("Author", "Hanako Yamada")
    png_info.add_text("Description", "Private test image")
    Image.new("RGB", (64, 48), "#4b8b72").save(png_path, pnginfo=png_info)

    pdf_path = folder / "private-document.pdf"
    pdf = canvas.Canvas(str(pdf_path))
    pdf.setAuthor("Taro Yamada")
    pdf.setTitle("Confidential draft")
    pdf.setCreator("MetaClean E2E")
    pdf.drawString(72, 760, "Metadata removal test")
    pdf.save()
    return png_path, pdf_path


def main() -> None:
    test_temp_root = ROOT / ".test-tmp"
    test_temp_root.mkdir(exist_ok=True)
    with TemporaryDirectory(dir=test_temp_root) as temp_dir:
        folder = Path(temp_dir)
        png_path, pdf_path = create_fixtures(folder)

        handler = partial(SimpleHTTPRequestHandler, directory=str(ROOT / "dist"))
        server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
        Thread(target=server.serve_forever, daemon=True).start()
        base_url = f"http://127.0.0.1:{server.server_port}"

        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(headless=True)
            errors = []
            ja_context = browser.new_context(locale="ja-JP", viewport={"width": 1440, "height": 1000})
            page = ja_context.new_page()
            page.on("console", lambda message: errors.append(message.text) if message.type == "error" else None)
            page.goto(base_url, wait_until="networkidle")
            assert page.locator("h1").inner_text() == "ファイルのメタデータを確認・削除"
            page.screenshot(path=ROOT / "metaclean-preview.png", full_page=True)
            ja_context.close()

            en_context = browser.new_context(locale="en-US", viewport={"width": 1440, "height": 1000})
            page = en_context.new_page()
            page.on("console", lambda message: errors.append(message.text) if message.type == "error" else None)
            page.goto(base_url, wait_until="networkidle")
            assert page.locator("h1").inner_text() == "Review and remove file metadata"
            page.locator("#file-input").set_input_files([png_path, pdf_path])
            page.locator(".file-status.ready").first.wait_for(timeout=10_000)
            assert page.locator(".file-status.ready").count() == 2
            before_text = page.locator("#file-list").inner_text()
            assert "Hanako Yamada" in before_text
            assert "Taro Yamada" in before_text

            page.get_by_role("button", name="Remove all").click()
            page.locator(".file-status.cleaned").first.wait_for(timeout=15_000)
            assert page.locator(".file-status.cleaned").count() == 2
            after_text = " ".join(page.locator(".comparison .after").all_inner_texts())
            assert "Hanako Yamada" not in after_text
            assert "Taro Yamada" not in after_text
            assert "Confidential draft" not in after_text
            page.screenshot(path=ROOT / "metaclean-results.png", full_page=True)

            with page.expect_download() as download_info:
                page.get_by_role("button", name="Download ZIP").click()
            zip_path = folder / "cleaned.zip"
            download_info.value.save_as(zip_path)
            en_context.close()
            browser.close()
        server.shutdown()

        assert not errors, f"Browser console errors: {errors}"
        with ZipFile(zip_path) as archive:
            names = set(archive.namelist())
            assert names == {"location-photo-clean.png", "private-document-clean.pdf"}
            archive.extractall(folder / "output")

        clean_png = folder / "output" / "location-photo-clean.png"
        clean_pdf = folder / "output" / "private-document-clean.pdf"
        with Image.open(clean_png) as image:
            assert "Author" not in image.info
            assert "Description" not in image.info
        metadata = PdfReader(clean_pdf).metadata
        for key in ("/Author", "/Title", "/Creator", "/Producer", "/CreationDate", "/ModDate"):
            assert not metadata.get(key), f"PDF metadata remains: {key}"

    try:
        test_temp_root.rmdir()
    except OSError:
        pass
    print("E2E passed: bilingual UI, PNG/PDF cleaning, comparison, and ZIP download")


if __name__ == "__main__":
    main()
