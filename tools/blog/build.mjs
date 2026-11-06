import { readdir, readFile, mkdir, writeFile, unlink, access } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import MarkdownIt from "markdown-it";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const sourceDirectory = path.join(root, "blog-posts");
const outputDirectory = path.join(root, "blog");
const manifestPath = path.join(outputDirectory, ".generated-files.json");
const author = "Mehmet Can";
const markdown = new MarkdownIt({ html: false, linkify: true });

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function parsePost(filename, source) {
  const match = source.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) {
    throw new Error(`${filename}: expected YAML-style front matter between --- lines`);
  }

  const metadata = {};
  for (const line of match[1].split(/\r?\n/)) {
    const entry = line.match(/^([a-z]+):\s*(.*?)\s*$/);
    if (!entry || !["title", "date", "description"].includes(entry[1])) {
      throw new Error(`${filename}: invalid or unsupported front matter: ${line}`);
    }
    if (entry[2].length === 0 || metadata[entry[1]]) {
      throw new Error(`${filename}: missing value or duplicate ${entry[1]} field`);
    }
    metadata[entry[1]] = entry[2].replace(/^(['"])(.*)\1$/, "$2");
  }

  if (!metadata.title || !metadata.date) {
    throw new Error(`${filename}: front matter must include title and date`);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(metadata.date)) {
    throw new Error(`${filename}: date must use YYYY-MM-DD format`);
  }
  const date = new Date(`${metadata.date}T00:00:00Z`);
  if (Number.isNaN(date.valueOf()) || date.toISOString().slice(0, 10) !== metadata.date) {
    throw new Error(`${filename}: invalid calendar date ${metadata.date}`);
  }

  return {
    slug: path.basename(filename, ".md"),
    title: metadata.title,
    date: metadata.date,
    description: metadata.description || "",
    body: markdown.render(match[2]),
  };
}

function pageTemplate(title, content, description = "", backLink = { href: "/", label: "Mehmet Can" }) {
  const safeTitle = escapeHtml(title);
  const safeDescription = description
    ? `<meta name="description" content="${escapeHtml(description)}">`
    : "";

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${safeTitle} | Mehmet Can</title>
  ${safeDescription}
  <style>
    :root { color-scheme: dark; font-family: Abel, "Helvetica Neue", sans-serif; background: #080808; color: #eee; }
    body { box-sizing: border-box; max-width: 760px; margin: 0 auto; padding: 64px 24px; line-height: 1.7; }
    a { color: #1af4a7; text-decoration: none; }
    a:hover { text-decoration: underline; }
    header { margin-bottom: 48px; }
    h1, h2, h3 { line-height: 1.25; color: #fff; }
    h1 { font-size: clamp(2rem, 6vw, 3rem); margin: 0 0 8px; }
    .eyebrow, time { color: #aaa; }
    article { overflow-wrap: anywhere; }
    article img { max-width: 100%; height: auto; }
    article pre { overflow-x: auto; padding: 16px; background: #171717; }
    article code { font-family: ui-monospace, monospace; }
    article blockquote { margin-left: 0; padding-left: 16px; border-left: 2px solid #1af4a7; color: #bbb; }
    .post { padding: 24px 0; border-top: 1px solid #333; }
    .post h2 { margin: 8px 0; }
    .byline { margin: 4px 0; color: #aaa; font-size: 0.95rem; }
    .back { display: inline-block; margin-bottom: 24px; }
    @media (max-width: 480px) { body { padding: 40px 20px; } }
  </style>
</head>
<body>
  <header>
    <a class="back" href="${backLink.href}">&larr; ${backLink.label}</a>
  </header>
  <main>${content}</main>
</body>
</html>
`;
}

async function exists(filePath) {
  try {
    await access(filePath);
    return true;
  } catch (error) {
    if (error.code === "ENOENT") return false;
    throw error;
  }
}

async function main() {
  const sourceFiles = (await readdir(sourceDirectory, { withFileTypes: true }))
    .filter((entry) => entry.isFile() && entry.name.endsWith(".md"))
    .map((entry) => entry.name)
    .sort();
  const posts = [];
  const slugs = new Set();

  for (const filename of sourceFiles) {
    const slug = path.basename(filename, ".md");
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
      throw new Error(`${filename}: filename must be a lowercase, hyphen-separated slug`);
    }
    if (slugs.has(slug)) throw new Error(`Duplicate post slug: ${slug}`);
    slugs.add(slug);
    posts.push(parsePost(filename, await readFile(path.join(sourceDirectory, filename), "utf8")));
  }
  posts.sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));

  await mkdir(outputDirectory, { recursive: true });
  let previousFiles = [];
  if (await exists(manifestPath)) {
    previousFiles = JSON.parse(await readFile(manifestPath, "utf8"));
    if (!Array.isArray(previousFiles) || previousFiles.some((file) =>
      typeof file !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*\/index\.html$/.test(file) && file !== "index.html"
    )) {
      throw new Error("Invalid generated-file manifest; refusing to remove unrecognized files");
    }
  }
  const generatedFiles = ["index.html", ...posts.map((post) => `${post.slug}/index.html`)];
  const previouslyGenerated = new Set(previousFiles);

  for (const file of generatedFiles) {
    const target = path.join(outputDirectory, file);
    if (await exists(target) && !previouslyGenerated.has(file)) {
      throw new Error(`Refusing to overwrite existing file: ${path.relative(root, target)}`);
    }
  }

  for (const staleFile of previousFiles.filter((file) => !generatedFiles.includes(file))) {
    await unlink(path.join(outputDirectory, staleFile));
  }

  const listItems = posts.map((post) => `
    <section class="post">
      <time datetime="${post.date}">${post.date}</time>
      <h2><a href="/blog/${post.slug}/">${escapeHtml(post.title)}</a></h2>
      <p class="byline">By ${escapeHtml(author)}</p>
      ${post.description ? `<p>${escapeHtml(post.description)}</p>` : ""}
    </section>`).join("");
  const listing = `<p class="eyebrow">WRITING</p>
    <h1>Blog</h1>
    <p>Thoughts, notes, and things I learn along the way.</p>
    ${listItems || "<p>New posts coming soon.</p>"}`;
  await writeFile(path.join(outputDirectory, "index.html"), pageTemplate("Blog", listing));

  for (const post of posts) {
    const article = `<p class="eyebrow"><time datetime="${post.date}">${post.date}</time></p>
      <h1>${escapeHtml(post.title)}</h1>
      <p class="byline">By ${escapeHtml(author)}</p>
      ${post.description ? `<p>${escapeHtml(post.description)}</p>` : ""}
      <article>${post.body}</article>`;
    const postDirectory = path.join(outputDirectory, post.slug);
    await mkdir(postDirectory, { recursive: true });
    await writeFile(
      path.join(postDirectory, "index.html"),
      pageTemplate(post.title, article, post.description, { href: "/blog/", label: "Back to posts" }),
    );
  }

  await writeFile(manifestPath, `${JSON.stringify(generatedFiles, null, 2)}\n`);
  console.log(`Generated ${posts.length} blog post${posts.length === 1 ? "" : "s"} in blog/`);
}

main().catch((error) => {
  console.error(`Blog build failed: ${error.message}`);
  process.exitCode = 1;
});
