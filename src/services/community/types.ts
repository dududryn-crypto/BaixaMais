/** Tipo isomórfico (servidor e navegador) de um comentário público. */
export interface PublicComment {
  id: string;
  authorName: string;
  body: string;
  isStaff: boolean;
  likeCount: number;
  createdAt: string;
  likedByMe: boolean;
  replies: PublicComment[];
}
