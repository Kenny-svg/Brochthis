# Brochthis

Turn a company website into a short brochure for customers, investors, and recruits.

## Run

```bash
cp .env.example .env.local
```

Put your OpenAI key in `.env.local`, then:

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

`OPENAI_LINK_MODEL` chooses the pages. `OPENAI_BROCHURE_MODEL` writes the brochure. The defaults are the course models `gpt-5-nano` and `gpt-6-luna`.
