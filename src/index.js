const core = require('@actions/core');
const { PDFDocument, degrees: pdfDegrees } = require('pdf-lib');
const fs = require('fs');
const path = require('path');

async function run() {
  try {
    const action = core.getInput('action', { required: true });
    const input = core.getInput('input', { required: true });
    const output = core.getInput('output') || 'output.pdf';

    switch (action) {
      case 'merge':
        await mergePdfs(input, output);
        break;
      case 'split':
        await splitPdf(input, output);
        break;
      case 'extract':
        await extractPages(input, output);
        break;
      case 'rotate':
        await rotatePdf(input, output);
        break;
      case 'compress':
        await compressPdf(input, output);
        break;
      case 'metadata':
        await getMetadata(input);
        break;
      default:
        core.setFailed(`Unknown action: ${action}. Use: merge, split, extract, rotate, compress, metadata`);
        return;
    }
  } catch (error) {
    core.setFailed(error.message);
  }
}

async function mergePdfs(input, output) {
  const files = input.split(',').map(f => f.trim());
  const merged = await PDFDocument.create();

  for (const file of files) {
    const bytes = fs.readFileSync(file);
    const doc = await PDFDocument.load(bytes);
    const pages = await merged.copyPages(doc, doc.getPageIndices());
    for (const page of pages) {
      merged.addPage(page);
    }
  }

  const outBytes = await merged.save();
  fs.writeFileSync(output, outBytes);

  core.setOutput('output_path', output);
  core.setOutput('page_count', String(merged.getPageCount()));
  core.setOutput('file_size', String(outBytes.length));
  core.info(`Merged ${files.length} PDFs → ${output} (${merged.getPageCount()} pages, ${outBytes.length} bytes)`);
}

async function splitPdf(input, outputDir) {
  const bytes = fs.readFileSync(input);
  const doc = await PDFDocument.load(bytes);
  const total = doc.getPageCount();

  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  const outputPaths = [];
  for (let i = 0; i < total; i++) {
    const single = await PDFDocument.create();
    const [page] = await single.copyPages(doc, [i]);
    single.addPage(page);
    const outPath = path.join(outputDir, `page_${i + 1}.pdf`);
    fs.writeFileSync(outPath, await single.save());
    outputPaths.push(outPath);
  }

  core.setOutput('output_path', outputDir);
  core.setOutput('page_count', String(total));
  core.info(`Split ${input} → ${total} pages in ${outputDir}`);
}

async function extractPages(input, output) {
  const pagesInput = core.getInput('pages');
  if (!pagesInput) {
    core.setFailed('Pages input is required for extract action (e.g., "1,3,5")');
    return;
  }

  const pageNums = pagesInput.split(',').map(n => parseInt(n.trim(), 10) - 1);
  const bytes = fs.readFileSync(input);
  const doc = await PDFDocument.load(bytes);
  const extracted = await PDFDocument.create();

  const validPages = pageNums.filter(p => p >= 0 && p < doc.getPageCount());
  const pages = await extracted.copyPages(doc, validPages);
  for (const page of pages) {
    extracted.addPage(page);
  }

  const outBytes = await extracted.save();
  fs.writeFileSync(output, outBytes);

  core.setOutput('output_path', output);
  core.setOutput('page_count', String(extracted.getPageCount()));
  core.setOutput('file_size', String(outBytes.length));
  core.info(`Extracted pages [${pagesInput}] → ${output} (${extracted.getPageCount()} pages)`);
}

async function rotatePdf(input, output) {
  const deg = parseInt(core.getInput('degrees') || '90', 10);
  const bytes = fs.readFileSync(input);
  const doc = await PDFDocument.load(bytes);

  const pages = doc.getPages();
  for (const page of pages) {
    page.setRotation(pdfDegrees(page.getRotation().angle + deg));
  }

  const outBytes = await doc.save();
  fs.writeFileSync(output, outBytes);

  core.setOutput('output_path', output);
  core.setOutput('page_count', String(pages.length));
  core.setOutput('file_size', String(outBytes.length));
  core.info(`Rotated ${pages.length} pages by ${deg}° → ${output}`);
}

async function compressPdf(input, output) {
  const bytes = fs.readFileSync(input);
  const doc = await PDFDocument.load(bytes);

  const outBytes = await doc.save({
    useObjectStreams: true,
    addDefaultPage: false,
  });
  fs.writeFileSync(output, outBytes);

  const inputSize = fs.statSync(input).size;
  const ratio = ((1 - outBytes.length / inputSize) * 100).toFixed(1);

  core.setOutput('output_path', output);
  core.setOutput('page_count', String(doc.getPageCount()));
  core.setOutput('file_size', String(outBytes.length));
  core.info(`Compressed ${input} (${inputSize} → ${outBytes.length} bytes, ${ratio}% reduction)`);
}

async function getMetadata(input) {
  const bytes = fs.readFileSync(input);
  const doc = await PDFDocument.load(bytes);

  const title = doc.getTitle() || '';
  const author = doc.getAuthor() || '';
  const pageCount = doc.getPageCount();

  core.setOutput('title', title);
  core.setOutput('author', author);
  core.setOutput('page_count', String(pageCount));
  core.setOutput('file_size', String(bytes.length));
  core.info(`Title: ${title || '(none)'}, Author: ${author || '(none)'}, Pages: ${pageCount}`);
}

run();
