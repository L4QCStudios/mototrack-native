import { Router } from "express";
import { pool } from "@workspace/db";
import { GetCommunityModerationAccessResponse, GetCommunityReportsResponse, ReviewCommunityReportBody,
  ReviewCommunityReportResponse, GetCommunityReportsQueryParams, ReviewCommunityReportParams,
  GetCommunityContentReviewsResponse, ReviewCommunityContentBody, ReviewCommunityContentParams, ReviewCommunityContentResponse } from "@workspace/api-zod";
import { identity } from "../lib/redline-identity";
import { isReviewer, communityReports, reviewCommunityReport, communityContentReviews, communityReviewPhoto, reviewCommunityContent } from "../lib/community-moderation";

const router = Router();
router.get("/content", async (req, res): Promise<void> => {
  const user = (await identity(req, true))!;
  res.json(GetCommunityContentReviewsResponse.parse(await communityContentReviews(user.id)));
});
router.get("/content/:reviewId/photo/:mediaId", async (req, res): Promise<void> => {
  const user = (await identity(req, true))!;
  const bytes = await communityReviewPhoto(user.id, String(req.params.reviewId), String(req.params.mediaId));
  res.set({ "Content-Type": "image/jpeg", "X-Content-Type-Options": "nosniff" }).send(bytes);
});
router.post("/content/:reviewId", async (req, res): Promise<void> => {
  const user = (await identity(req, true))!;
  const { reviewId } = ReviewCommunityContentParams.parse(req.params);
  const data = ReviewCommunityContentBody.parse(req.body);
  res.json(ReviewCommunityContentResponse.parse(await reviewCommunityContent(user.id, reviewId, data)));
});
router.get("/access", async (req, res): Promise<void> => {
  const user = (await identity(req, true))!;
  res.json(GetCommunityModerationAccessResponse.parse({ authorized: await isReviewer(pool, user.id) }));
});
router.get("/reports", async (req, res): Promise<void> => {
  const user = (await identity(req, true))!;
  const { page = 1 } = GetCommunityReportsQueryParams.parse(req.query);
  res.json(GetCommunityReportsResponse.parse(await communityReports(user.id, page)));
});
router.post("/reports/:reportId", async (req, res): Promise<void> => {
  const user = (await identity(req, true))!;
  const { reportId } = ReviewCommunityReportParams.parse(req.params);
  const body = ReviewCommunityReportBody.parse(req.body);
  res.json(ReviewCommunityReportResponse.parse(await reviewCommunityReport(user.id, reportId, body)));
});
export default router;
