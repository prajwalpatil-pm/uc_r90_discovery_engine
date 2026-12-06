declare module "google-play-scraper" {
  interface ReviewOptions {
    appId: string;
    lang?: string;
    country?: string;
    sort?: number;
    num?: number;
    paginate?: boolean;
  }
  interface GPlayReview {
    id: string;
    text: string;
    score: number;
    date: string;
    url?: string;
  }
  const gplay: {
    sort: { NEWEST: number; RATING: number; HELPFULNESS: number };
    reviews(opts: ReviewOptions): Promise<{ data: GPlayReview[] }>;
  };
  export default gplay;
}
