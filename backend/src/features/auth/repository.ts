import { prisma } from "@/lib/prisma";

/** userTableからidを取得する */
export const findUserById = async (id: number) => {
  return prisma.user.findUnique({ where: { id } });
};

/** userTableからfirebaseUidを取得する（紐づく社員のidも読む） */
export const findUserByFirebaseUid = async (firebaseUid: string) => {
  return prisma.user.findUnique({
    where: { firebaseUid },
    include: {
      role: true,
      employee: { select: { id: true, isDelete: true } },
    },
  });
};

export const createUser = async (firebaseUid: string) => {
  return prisma.user.create({
    data: { firebaseUid },
  });
};
