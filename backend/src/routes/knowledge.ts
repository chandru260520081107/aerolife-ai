import { Router } from 'express';
import { knowledgeAskSchema, knowledgeQuerySchema, parse } from '../api/schemas.js';
import { currentUserId, requireAuth } from '../middleware/auth.js';
import { rateLimit } from '../middleware/rateLimit.js';
import { getArticle, listArticles, searchArticles } from '../services/knowledge.js';
import { notFound } from '../lib/errors.js';
import type { AppDependencies } from '../wiring.js';

export function createKnowledgeRouter(deps: AppDependencies): Router {
  const router = Router();
  const { repos, services } = deps;

  router.use(requireAuth(repos.users));

  router.get('/articles', (req, res) => {
    const query = parse(knowledgeQuerySchema, req.query);
    const articles = query.q ? searchArticles(query.q, 10) : listArticles();
    res.json({
      articles: articles.map((article) => ({
        slug: article.slug,
        title: article.title,
        summary: article.summary,
        readingMinutes: article.readingMinutes,
        tags: article.tags,
      })),
    });
  });

  router.get('/articles/:slug', (req, res) => {
    const slug = String(req.params.slug ?? '');
    const article = getArticle(slug);
    if (!article) throw notFound('Article not found');
    res.json({ article });
  });

  router.post(
    '/ask',
    rateLimit({
      windowMs: 60 * 60_000,
      max: 30,
      prefix: 'knowledge',
      message: 'Too many knowledge questions this hour. Try again later.',
    }),
    async (req, res) => {
      const userId = currentUserId(req);
      const input = parse(knowledgeAskSchema, req.body);
      const result = await services.knowledge.ask(input.question);
      res.json({ ...result, userId });
    },
  );

  return router;
}
