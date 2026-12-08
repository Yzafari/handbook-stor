import prisma from '../../config/database.js';
import { AppError } from '../../utils/response.util.js';

const adminCategorySelect = {
  id: true,
  name: true,
  parentId: true,
  sortOrder: true,
  isActive: true,
};

export async function createCategory(data = {}) {
  return prisma.marketCategory.create({
    data: {
      name: data.name,
      parentId: data.parentId ?? null,
      sortOrder: data.sortOrder ?? 0,
    },
    select: adminCategorySelect,
  });
}

export async function updateCategory(id, data = {}) {
  return prisma.marketCategory.update({
    where: { id },
    data: {
      name: data.name,
      parentId: data.parentId,
      sortOrder: data.sortOrder,
    },
    select: adminCategorySelect,
  });
}

export async function deleteCategory(id) {
  const productCount = await prisma.marketProduct.count({
    where: { categoryId: id },
  });

  if (productCount > 0) {
    throw new AppError(409, 'CATEGORY_NOT_EMPTY', 'دسته‌بندی دارای محصول است و قابل حذف نیست');
  }

  return prisma.marketCategory.delete({
    where: { id },
    select: { id: true },
  });
}

export async function listCategoriesAdmin() {
  return prisma.marketCategory.findMany({
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    select: adminCategorySelect,
  });
}
