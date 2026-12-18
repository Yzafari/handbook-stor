import prisma from '../../config/database.js';
import { AppError } from '../../utils/response.util.js';

const adminCategorySelect = {
  id: true,
  name: true,
  slug: true,
  parentId: true,
  sortOrder: true,
  isActive: true,
};

export async function createCategory(data = {}) {
  // Validate name length
  if (!data.name || data.name.trim().length < 2 || data.name.trim().length > 80) {
    throw new AppError(400, 'INVALID_NAME', 'نام دسته‌بندی باید بین 2 تا 80 کاراکتر باشد');
  }

  // Validate slug
  if (data.slug && !/^[a-z0-9-]+$/.test(data.slug)) {
    throw new AppError(400, 'INVALID_SLUG', 'اسلاگ باید با حروف کوچک، اعداد و خط تیره باشد');
  }

  // Check parent exists
  if (data.parentId) {
    const parent = await prisma.marketCategory.findUnique({ where: { id: data.parentId } });
    if (!parent) {
      throw new AppError(404, 'PARENT_NOT_FOUND', 'دسته‌بندی والد یافت نشد');
    }
  }

  // Check duplicate name within siblings
  const existing = await prisma.marketCategory.findFirst({
    where: { name: data.name.trim(), parentId: data.parentId ?? null },
  });
  if (existing) {
    throw new AppError(409, 'DUPLICATE_NAME', 'نام دسته‌بندی در این سطح تکراری است');
  }

  // Check duplicate slug globally
  const slug = data.slug || data.name.trim().toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
  const existingSlug = await prisma.marketCategory.findUnique({ where: { slug } });
  if (existingSlug) {
    throw new AppError(409, 'DUPLICATE_SLUG', 'اسلاگ دسته‌بندی تکراری است');
  }

  return prisma.marketCategory.create({
    data: {
      name: data.name.trim(),
      slug,
      parentId: data.parentId ?? null,
      sortOrder: data.sortOrder ?? 0,
      isActive: data.isActive ?? true,
    },
    select: adminCategorySelect,
  });
}

export async function updateCategory(id, data = {}) {
  const existing = await prisma.marketCategory.findUnique({ where: { id } });
  if (!existing) {
    throw new AppError(404, 'NOT_FOUND', 'دسته‌بندی یافت نشد');
  }

  // Validate name length
  if (data.name && (data.name.trim().length < 2 || data.name.trim().length > 80)) {
    throw new AppError(400, 'INVALID_NAME', 'نام دسته‌بندی باید بین 2 تا 80 کاراکتر باشد');
  }

  // Validate slug
  if (data.slug && !/^[a-z0-9-]+$/.test(data.slug)) {
    throw new AppError(400, 'INVALID_SLUG', 'اسلاگ باید با حروف کوچک، اعداد و خط تیره باشد');
  }

  // Check parent exists
  if (data.parentId) {
    const parent = await prisma.marketCategory.findUnique({ where: { id: data.parentId } });
    if (!parent) {
      throw new AppError(404, 'PARENT_NOT_FOUND', 'دسته‌بندی والد یافت نشد');
    }
    // Cycle detection: parent must not be a descendant of current category
    let current = parent;
    while (current) {
      if (current.id === id) {
        throw new AppError(400, 'CYCLE_DETECTED', 'نمی‌توان دسته‌بندی را به فرزند خود منتقل کرد');
      }
      if (!current.parentId) break;
      current = await prisma.marketCategory.findUnique({ where: { id: current.parentId } });
    }
  }

  // Check duplicate name within siblings (if name or parentId changed)
  if (data.name || data.parentId !== undefined) {
    const siblingParentId = data.parentId !== undefined ? data.parentId : existing.parentId;
    const siblingName = data.name ? data.name.trim() : existing.name;
    const duplicateName = await prisma.marketCategory.findFirst({
      where: { name: siblingName, parentId: siblingParentId, id: { not: id } },
    });
    if (duplicateName) {
      throw new AppError(409, 'DUPLICATE_NAME', 'نام دسته‌بندی در این سطح تکراری است');
    }
  }

  // Check duplicate slug globally
  if (data.slug) {
    const existingSlug = await prisma.marketCategory.findUnique({ where: { slug: data.slug } });
    if (existingSlug && existingSlug.id !== id) {
      throw new AppError(409, 'DUPLICATE_SLUG', 'اسلاگ دسته‌بندی تکراری است');
    }
  }

  return prisma.marketCategory.update({
    where: { id },
    data: {
      name: data.name ? data.name.trim() : undefined,
      slug: data.slug !== undefined ? data.slug : undefined,
      parentId: data.parentId,
      sortOrder: data.sortOrder,
      isActive: data.isActive,
    },
    select: adminCategorySelect,
  });
}

export async function deleteCategory(id) {
  const category = await prisma.marketCategory.findUnique({ where: { id } });
  if (!category) {
    throw new AppError(404, 'NOT_FOUND', 'دسته‌بندی یافت نشد');
  }

  const productCount = await prisma.marketProduct.count({
    where: { categoryId: id },
  });

  if (productCount > 0) {
    throw new AppError(409, 'CATEGORY_NOT_EMPTY', 'دسته‌بندی دارای محصول است و قابل حذف نیست');
  }

  // Check for child categories
  const childCount = await prisma.marketCategory.count({
    where: { parentId: id },
  });
  if (childCount > 0) {
    throw new AppError(409, 'CATEGORY_HAS_CHILDREN', 'دسته‌بندی دارای زیردسته‌بندی است و قابل حذف نیست');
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

export async function getCategoryTree() {
  const allCategories = await prisma.marketCategory.findMany({
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    select: adminCategorySelect,
  });

  // Build tree structure
  const categoryMap = new Map();
  const roots = [];

  for (const cat of allCategories) {
    categoryMap.set(cat.id, { ...cat, children: [] });
  }

  for (const cat of allCategories) {
    const node = categoryMap.get(cat.id);
    if (cat.parentId && categoryMap.has(cat.parentId)) {
      categoryMap.get(cat.parentId).children.push(node);
    } else {
      roots.push(node);
    }
  }

  return roots;
}