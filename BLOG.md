# Writing blog posts

Blog posts are written as Markdown files in `blog-posts/`. The local generator
creates static HTML in `blog/`; GitHub Pages serves those files without needing
a server or running the generator in production.

## Create a post

Add a `.md` file with a lowercase, hyphen-separated filename, for example
`my-new-post.md`:

```markdown
---
title: My new post
date: 2026-11-06
description: A short summary shown on the blog index.
---

Write the post here using Markdown.
```

`title` and `date` are required. Dates must use `YYYY-MM-DD`. `description` is
optional. The filename becomes the URL: `blog-posts/my-new-post.md` generates
`/blog/my-new-post/`.

## Build and publish

Run the generator locally:

```sh
npm --prefix tools/blog install
npm run build:blog
```

Review and commit both the Markdown source and generated `blog/` files, then
push to `master`. GitHub Pages will publish the already-generated HTML; no build
step runs on GitHub.
