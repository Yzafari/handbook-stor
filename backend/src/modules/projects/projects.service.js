import { randomUUID } from 'node:crypto';
import prisma from '../../config/database.js';
import { AppError } from '../../utils/response.util.js';
import { createNotification } from '../../services/notification.service.js';
import logger from '../../utils/logger.util.js';
import {
  CHAT_MESSAGE_SELECT,
  formatChatMessage,
  validateMessagePayload,
  validateTopic,
  resolveMentions,
} from '../chat/chat.shared.js';

const PROJECT_SELECT = {
  id: true,
  code: true,
  name: true,
  description: true,
  type: true,
  status: true,
  startDate: true,
  expectedEndDate: true,
  organizationName: true,
  employerName: true,
  contractorName: true,
  createdById: true,
  projectManagerUserId: true,
  employerUserId: true,
  supervisorUserId: true,
  contractorUserId: true,
  technicalLeadUserId: true,
  province: true,
  county: true,
  address: true,
  latitude: true,
  longitude: true,
  archivedAt: true,
  createdAt: true,
  updatedAt: true,
};

const CHAT_MEMBER_PERMISSIONS = [
  'project:read',
  'workspace:read',
  'conversation:read',
  'conversation:write',
];

const DEFAULT_PROJECT_ROLES = [
  {
    key: 'OWNER',
    name: 'مالک پروژه (مدیر)',
    permissions: [
      'project:read',
      'project:update',
      'project:archive',
      'project:manage_members',
      'project:manage_roles',
      'workspace:read',
      'conversation:read',
      'conversation:write',
      'conversation:manage',
    ],
  },
  {
    key: 'MANAGER',
    name: 'مدیر',
    permissions: [
      'project:read',
      'project:update',
      'project:manage_members',
      'workspace:read',
      'conversation:read',
      'conversation:write',
      'conversation:manage',
    ],
  },
  {
    key: 'SUPERVISOR',
    name: 'ناظر پروژه',
    permissions: CHAT_MEMBER_PERMISSIONS,
  },
  {
    key: 'DESIGNER',
    name: 'طراح',
    permissions: CHAT_MEMBER_PERMISSIONS,
  },
  {
    key: 'TECHNICIAN',
    name: 'تکنسین',
    permissions: CHAT_MEMBER_PERMISSIONS,
  },
  {
    key: 'USER',
    name: 'یوزر عادی',
    permissions: CHAT_MEMBER_PERMISSIONS,
  },
  {
    key: 'MEMBER',
    name: 'عضو پروژه',
    permissions: CHAT_MEMBER_PERMISSIONS,
  },
  {
    key: 'VIEWER',
    name: 'مشاهده‌گر پروژه',
    permissions: [
      'project:read',
      'workspace:read',
      'conversation:read',
    ],
  },
];

/** A manager role may only be granted by the project owner. */
export function canAssignProjectRole(actorRoleKey, targetRoleKey) {
  if (targetRoleKey === 'MANAGER') return actorRoleKey === 'OWNER';
  return true;
}

// The single source of truth for role names. The route schema and the
// manager-assignment whitelist both derive from these seeds, so an unseeded
// role (for example a leftover ADMIN) can never be offered to clients.
export const PROJECT_ROLE_KEYS = DEFAULT_PROJECT_ROLES.map((role) => role.key);
export const MANAGER_ASSIGNABLE_ROLES = PROJECT_ROLE_KEYS.filter(
  (key) => key !== 'OWNER' && key !== 'MANAGER',
);

function canManageConversation(roleKey, permissions = []) {
  return roleKey === 'OWNER' || roleKey === 'MANAGER' || permissions.includes('conversation:manage');
}

async function publishRoomSafe(room, event, payload) {
  try {
    const { publishToRoom } = await import('../../services/realtime.service.js');
    publishToRoom(room, event, payload);
  } catch { /* realtime optional */ }
}

async function removeUserFromRoomSafe(userId, room) {
  try {
    const { removeUserFromRoom } = await import('../../services/realtime.service.js');
    removeUserFromRoom(userId, room);
  } catch { /* realtime optional */ }
}

function createProjectCode() {
  return `PRJ-${randomUUID().replaceAll('-', '').toUpperCase()}`;
}

function normalizeOptionalText(value) {
  if (value === undefined || value === null) return null;

  const normalized = String(value).trim();

  return normalized.length ? normalized : null;
}

function normalizeLimit(value, fallback = 20, max = 100) {
  const num = Number(value);

  if (!Number.isFinite(num) || num <= 0) return fallback;

  return Math.min(Math.floor(num), max);
}

export async function createProject({ data, userId }) {
  if (!userId) {
    throw new AppError(
      401,
      'UNAUTHORIZED',
      'برای ایجاد پروژه باید وارد حساب کاربری شوید'
    );
  }

  if (!data || typeof data.name !== 'string' || !data.name.trim()) {
    throw new AppError(
      400,
      'INVALID_PROJECT_NAME',
      'نام پروژه الزامی است و نمی‌تواند خالی باشد'
    );
  }

  if (typeof data.type !== 'string' || !data.type.trim()) {
    throw new AppError(
      400,
      'INVALID_PROJECT_TYPE',
      'نوع پروژه الزامی است و نمی‌تواند خالی باشد'
    );
  }

  const creator = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      isActive: true,
    },
  });

  if (!creator || creator.isActive === false) {
    throw new AppError(
      401,
      'INVALID_USER',
      'حساب کاربری معتبر نیست یا غیرفعال شده است'
    );
  }

  const projectCode = createProjectCode();

  return prisma.$transaction(async (tx) => {
    // Validate all optional project user assignments before creating records.
    const assignedUserIds = [
      data.projectManagerUserId,
      data.employerUserId,
      data.supervisorUserId,
      data.contractorUserId,
      data.technicalLeadUserId,
    ].filter(Boolean);

    const uniqueAssignedUserIds = [...new Set(assignedUserIds)];

    if (uniqueAssignedUserIds.length > 0) {
      const validUsers = await tx.user.findMany({
        where: {
          id: { in: uniqueAssignedUserIds },
          isActive: true,
        },
        select: {
          id: true,
        },
      });

      const validUserIds = new Set(validUsers.map((user) => user.id));

      const invalidUserIds = uniqueAssignedUserIds.filter(
        (id) => !validUserIds.has(id)
      );

      if (invalidUserIds.length > 0) {
        throw new AppError(
          400,
          'INVALID_PROJECT_USER',
          'یکی از کاربران انتخاب‌شده وجود ندارد یا حساب او غیرفعال است'
        );
      }
    }

    const project = await tx.project.create({
      data: {
        code: projectCode,
        name: data.name.trim(),
        description: normalizeOptionalText(data.description),
        type: data.type.trim(),

        startDate: data.startDate ?? null,
        expectedEndDate: data.expectedEndDate ?? null,

        organizationName: normalizeOptionalText(data.organizationName),
        employerName: normalizeOptionalText(data.employerName),
        contractorName: normalizeOptionalText(data.contractorName),

        createdById: userId,

        projectManagerUserId: data.projectManagerUserId ?? null,
        employerUserId: data.employerUserId ?? null,
        supervisorUserId: data.supervisorUserId ?? null,
        contractorUserId: data.contractorUserId ?? null,
        technicalLeadUserId: data.technicalLeadUserId ?? null,

        province: normalizeOptionalText(data.province),
        county: normalizeOptionalText(data.county),
        address: normalizeOptionalText(data.address),

        latitude: data.latitude ?? null,
        longitude: data.longitude ?? null,
      },
      select: PROJECT_SELECT,
    });

    const createdRoles = {};

    for (const roleDefinition of DEFAULT_PROJECT_ROLES) {
      const role = await tx.projectRole.create({
        data: {
          projectId: project.id,
          key: roleDefinition.key,
          name: roleDefinition.name,
          isSystem: true,
        },
        select: {
          id: true,
          key: true,
        },
      });

      createdRoles[role.key] = role.id;

      await tx.projectRolePermission.createMany({
        data: roleDefinition.permissions.map((permission) => ({
          projectRoleId: role.id,
          permission,
        })),
      });
    }

    await tx.projectMember.create({
      data: {
        projectId: project.id,
        userId,
        roleId: createdRoles.OWNER,
        status: 'ACTIVE',
      },
    });

    const workspace = await tx.projectWorkspace.create({
      data: {
        projectId: project.id,
      },
      select: {
        id: true,
        projectId: true,
        createdAt: true,
      },
    });

    const conversation = await tx.conversation.create({
      data: {
        projectId: project.id,
        title: `گفت‌وگوی پروژه ${project.name}`,
      },
      select: {
        id: true,
        projectId: true,
        title: true,
        createdAt: true,
      },
    });

    await tx.conversationMember.create({
      data: {
        conversationId: conversation.id,
        userId,
        status: 'ACTIVE',
      },
    });

    return {
      ...project,
      creatorRole: 'OWNER',
      workspace,
      conversation,
    };
  });
}

export async function listProjects({ userId, cursor, limit }) {
  const take = normalizeLimit(limit);

  const accessibleWhere = {
    archivedAt: null,
    members: {
      some: {
        userId,
        status: 'ACTIVE',
      },
    },
  };

  // Verify the cursor project is visible to the caller before using it.
  if (cursor) {
    const cursorVisible = await prisma.project.findFirst({
      where: { AND: [accessibleWhere, { id: cursor }] },
      select: { id: true },
    });

    if (!cursorVisible) {
      throw new AppError(400, 'INVALID_CURSOR', 'نشانگر صفحه معتبر نیست');
    }
  }

  const projects = await prisma.project.findMany({
    where: accessibleWhere,
    orderBy: [
      { updatedAt: 'desc' },
      { id: 'desc' },
    ],
    ...(cursor
      ? {
          cursor: { id: cursor },
          skip: 1,
        }
      : {}),
    take: take + 1,
    select: {
      ...PROJECT_SELECT,
      workspace: {
        select: {
          id: true,
        },
      },
      conversation: {
        select: {
          id: true,
          title: true,
        },
      },
      _count: {
        select: {
          members: {
            where: {
              status: 'ACTIVE',
            },
          },
        },
      },
    },
  });

  const hasMore = projects.length > take;
  const items = hasMore ? projects.slice(0, take) : projects;
  const nextCursor = hasMore ? items[items.length - 1].id : null;

  return { items, nextCursor, hasMore };
}

export async function getProjectDetail({ projectId, userId }) {
  const project = await prisma.project.findFirst({
    where: {
      id: projectId,
      archivedAt: null,
      members: {
        some: {
          userId,
          status: 'ACTIVE',
        },
      },
    },
    select: {
      ...PROJECT_SELECT,

      createdBy: {
        select: {
          id: true,
          name: true,
        },
      },

      members: {
        where: {
          status: 'ACTIVE',
        },
        orderBy: {
          joinedAt: 'asc',
        },
        select: {
          id: true,
          userId: true,
          status: true,
          joinedAt: true,
          user: {
            select: {
              id: true,
              name: true,
              avatarUrl: true,
              jobRole: true,
            },
          },
          projectRole: {
            select: {
              id: true,
              key: true,
              name: true,
            },
          },
        },
      },

      workspace: {
        select: {
          id: true,
          createdAt: true,
        },
      },

      conversation: {
        select: {
          id: true,
          title: true,
          isClosed: true,
          closedAt: true,
          createdAt: true,
        },
      },

      roles: {
        select: {
          id: true,
          key: true,
          name: true,
          isSystem: true,
          permissions: {
            select: {
              permission: true,
            },
          },
        },
      },
    },
  });

  if (!project) {
    throw new AppError(
      404,
      'PROJECT_NOT_FOUND',
      'پروژه یافت نشد یا شما عضو فعال آن نیستید'
    );
  }

  return {
    ...project,
    roles: project.roles.map((role) => ({
      ...role,
      permissions: role.permissions.map((item) => item.permission),
    })),
  };
}


export async function addProjectMember({
  projectId,
  userId,
  email,
  roleKey,
  actor,
}) {
  if (!actor?.userId || !actor?.permissions?.includes('project:manage_members')) {
    throw new AppError(
      403,
      'PROJECT_PERMISSION_DENIED',
      'شما مجوز افزودن همکار به این پروژه را ندارید. برای دریافت دسترسی با مالک پروژه تماس بگیرید.'
    );
  }

  if ((!userId && !email) || (userId && email)) {
    throw new AppError(
      400,
      'INVALID_MEMBER_IDENTIFIER',
      'برای افزودن همکار باید فقط شناسه کاربری یا ایمیل او را وارد کنید.'
    );
  }

  if (!PROJECT_ROLE_KEYS.includes(roleKey) || roleKey === 'OWNER') {
    throw new AppError(
      400,
      'INVALID_PROJECT_ROLE',
      'نقش انتخاب‌شده معتبر نیست. یکی از نقش‌های مجاز پروژه را انتخاب کنید.'
    );
  }

  try {
    return await prisma.$transaction(async (tx) => {
      const project = await tx.project.findFirst({
        where: {
          id: projectId,
          archivedAt: null,
        },
        select: {
          id: true,
        },
      });

      if (!project) {
        throw new AppError(
          404,
          'PROJECT_NOT_FOUND',
          'پروژه موردنظر یافت نشد یا بایگانی شده است. شناسه پروژه را بررسی کنید.'
        );
      }

      const targetUser = userId
        ? await tx.user.findUnique({
            where: { id: userId },
            select: {
              id: true,
              name: true,
              email: true,
              avatarUrl: true,
              jobRole: true,
              isActive: true,
            },
          })
        : await tx.user.findFirst({
            where: {
              email: {
                equals: String(email).trim(),
                mode: 'insensitive',
              },
            },
            select: {
              id: true,
              name: true,
              email: true,
              avatarUrl: true,
              jobRole: true,
              isActive: true,
            },
          });

      if (!targetUser) {
        throw new AppError(
          404,
          'MEMBER_USER_NOT_FOUND',
          'حساب کاربری این همکار پیدا نشد. شناسه یا ایمیل را بررسی کنید.'
        );
      }

      if (!targetUser.isActive) {
        throw new AppError(
          400,
          'MEMBER_USER_INACTIVE',
          'حساب کاربری این همکار غیرفعال است و امکان افزودن او به پروژه وجود ندارد.'
        );
      }

      if (targetUser.id === actor.userId) {
        throw new AppError(
          400,
          'CANNOT_ADD_SELF',
          'شما از قبل عضو این پروژه هستید و نمی‌توانید خودتان را دوباره اضافه کنید.'
        );
      }

      const existingMember = await tx.projectMember.findUnique({
        where: {
          projectId_userId: {
            projectId,
            userId: targetUser.id,
          },
        },
        select: {
          id: true,
          status: true,
        },
      });

      if (existingMember?.status === 'ACTIVE') {
        throw new AppError(
          409,
          'PROJECT_MEMBER_ALREADY_EXISTS',
          'این همکار در حال حاضر عضو فعال پروژه است. نیازی به افزودن مجدد او نیست.'
        );
      }

      if (existingMember) {
        // Removed/suspended members can be re-added by a manager.
        if (existingMember.status !== 'REMOVED' && existingMember.status !== 'SUSPENDED') {
          throw new AppError(
            409,
            'PROJECT_MEMBER_INACTIVE',
            'وضعیت عضویت این همکار اجازه افزودن مجدد را نمی‌دهد'
          );
        }
      }

      let targetRole = await tx.projectRole.findUnique({
        where: {
          projectId_key: {
            projectId,
            key: roleKey,
          },
        },
        include: {
          permissions: {
            select: {
              permission: true,
            },
          },
        },
      });

      if (!targetRole) {
        // Older projects were seeded before newer roles existed; add the role
        // definition on demand so old projects can use the new roles too.
        const definition = DEFAULT_PROJECT_ROLES.find((item) => item.key === roleKey);
        if (definition) {
          const createdRole = await tx.projectRole.create({
            data: { projectId, key: definition.key, name: definition.name, isSystem: true },
            select: { id: true, key: true, name: true },
          });
          await tx.projectRolePermission.createMany({
            data: definition.permissions.map((permission) => ({
              projectRoleId: createdRole.id,
              permission,
            })),
          });
          targetRole = {
            ...createdRole,
            permissions: definition.permissions.map((permission) => ({ permission })),
          };
        }
      }

      if (!targetRole) {
        throw new AppError(
          400,
          'PROJECT_ROLE_NOT_FOUND',
          'نقش انتخاب‌شده در این پروژه وجود ندارد. صفحه پروژه را به‌روزرسانی و دوباره تلاش کنید.'
        );
      }

      const actorPermissions = new Set(actor.permissions);

      // Managers can invite members, but only the project owner may appoint
      // another manager (otherwise managers can replicate themselves forever).
      if (!canAssignProjectRole(actor.roleKey, targetRole.key)) {
        throw new AppError(
          403,
          'PROJECT_ROLE_ESCALATION_DENIED',
          'فقط مالک پروژه می‌تواند نقش مدیر پروژه تعیین کند'
        );
      }

      const hasExcessPermission = targetRole.permissions.some(
        (item) => !actorPermissions.has(item.permission)
      );

      if (hasExcessPermission) {
        throw new AppError(
          403,
          'PROJECT_ROLE_ESCALATION_DENIED',
          'نقش انتخاب‌شده دسترسی‌هایی بیشتر از سطح دسترسی شما دارد. لطفاً نقش پایین‌تری انتخاب کنید.'
        );
      }

      const membership = existingMember
        ? await tx.projectMember.update({
            where: { id: existingMember.id },
            data: { roleId: targetRole.id, status: 'ACTIVE' },
            select: {
              id: true,
              projectId: true,
              userId: true,
              status: true,
              joinedAt: true,
              projectRole: { select: { id: true, key: true, name: true } },
              user: {
                select: { id: true, name: true, email: true, avatarUrl: true, jobRole: true },
              },
            },
          })
        : await tx.projectMember.create({
            data: {
              projectId,
              userId: targetUser.id,
              roleId: targetRole.id,
              status: 'ACTIVE',
            },
            select: {
              id: true,
              projectId: true,
              userId: true,
              status: true,
              joinedAt: true,
              projectRole: {
                select: {
                  id: true,
                  key: true,
                  name: true,
                },
              },
              user: {
                select: {
                  id: true,
                  name: true,
                  email: true,
                  avatarUrl: true,
                  jobRole: true,
                },
              },
            },
          });

      const conversation = await tx.conversation.findUnique({
        where: {
          projectId,
        },
        select: {
          id: true,
        },
      });

      if (!conversation) {
        throw new AppError(
          409,
          'PROJECT_CONVERSATION_NOT_FOUND',
          'اتاق گفت‌وگوی این پروژه پیدا نشد. افزودن همکار انجام نشد؛ لطفاً موضوع را به مدیر سامانه گزارش دهید.'
        );
      }

      await tx.conversationMember.upsert({
        where: {
          conversationId_userId: {
            conversationId: conversation.id,
            userId: targetUser.id,
          },
        },
        create: {
          conversationId: conversation.id,
          userId: targetUser.id,
          status: 'ACTIVE',
        },
        update: {
          status: 'ACTIVE',
          leftAt: null,
          joinedAt: new Date(),
        },
      });

      return membership;
    });
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    if (error?.code === 'P2002') {
      // P2002 ممکن است برای ProjectMember یا ConversationMember رخ دهد.
      throw new AppError(
        409,
        'PROJECT_MEMBER_CONFLICT',
        'افزودن همکار با تداخل داده مواجه شد. لطفاً فهرست اعضای پروژه و گفت‌وگو را بررسی و دوباره تلاش کنید.'
      );
    }

    throw error;
  }
}

export async function listProjectMembers({ projectId, userId }) {
  if (!projectId || !userId) {
    throw new AppError(
      401,
      'UNAUTHORIZED',
      'برای مشاهده اعضای پروژه باید وارد حساب کاربری شوید'
    );
  }

  // Defense in depth: the route already checks project:read, but the service
  // must not return a roster to a non-member if it is reused elsewhere.
  const membership = await prisma.projectMember.findFirst({
    where: {
      projectId,
      userId,
      status: 'ACTIVE',
      project: { archivedAt: null },
    },
    select: { id: true },
  });

  if (!membership) {
    throw new AppError(404, 'PROJECT_NOT_FOUND', 'پروژه پیدا نشد یا به آن دسترسی ندارید');
  }

  const members = await prisma.projectMember.findMany({
    where: {
      projectId,
      status: 'ACTIVE',
    },
    orderBy: {
      joinedAt: 'asc',
    },
    select: {
      id: true,
      userId: true,
      status: true,
      joinedAt: true,
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          avatarUrl: true,
          jobRole: true,
        },
      },
      projectRole: {
        select: {
          id: true,
          key: true,
          name: true,
        },
      },
    },
  });

  return members;
}

export async function leaveProjectConversation({ projectId, userId }) {
  if (!projectId || !userId) {
    throw new AppError(
      400,
      'INVALID_CONVERSATION_REQUEST',
      'اطلاعات پروژه یا کاربر ناقص است. صفحه را به‌روزرسانی و دوباره تلاش کنید.'
    );
  }

  return prisma.$transaction(async (tx) => {
    const project = await tx.project.findFirst({
      where: {
        id: projectId,
        archivedAt: null,
        members: {
          some: {
            userId,
            status: 'ACTIVE',
          },
        },
      },
      select: {
        id: true,
        conversation: {
          select: {
            id: true,
          },
        },
      },
    });

    if (!project) {
      throw new AppError(
        404,
        'PROJECT_NOT_FOUND',
        'پروژه پیدا نشد یا عضویت فعال شما در آن وجود ندارد. وضعیت عضویت خود را بررسی کنید.'
      );
    }

    if (!project.conversation) {
      throw new AppError(
        409,
        'PROJECT_CONVERSATION_NOT_FOUND',
        'اتاق گفت‌وگوی این پروژه در دسترس نیست. لطفاً موضوع را به مدیر سامانه گزارش دهید.'
      );
    }

    const membership = await tx.conversationMember.findUnique({
      where: {
        conversationId_userId: {
          conversationId: project.conversation.id,
          userId,
        },
      },
      select: {
        id: true,
        status: true,
      },
    });

    if (!membership || membership.status !== 'ACTIVE') {
      throw new AppError(
        409,
        'CONVERSATION_MEMBERSHIP_NOT_ACTIVE',
        'شما در حال حاضر عضو فعال گفت‌وگوی این پروژه نیستید. نیازی به خروج مجدد وجود ندارد.'
      );
    }

    await tx.conversationMember.update({
      where: {
        id: membership.id,
      },
      data: {
        status: 'LEFT',
        leftAt: new Date(),
      },
    });

    return {
      projectId,
      conversationId: project.conversation.id,
      status: 'LEFT',
      projectMembershipPreserved: true,
    };
  });
}

export async function rejoinProjectConversation({ projectId, userId }) {
  if (!projectId || !userId) {
    throw new AppError(
      400,
      'INVALID_CONVERSATION_REQUEST',
      'اطلاعات پروژه یا کاربر ناقص است. صفحه را به‌روزرسانی و دوباره تلاش کنید.'
    );
  }

  return prisma.$transaction(async (tx) => {
    const project = await tx.project.findFirst({
      where: {
        id: projectId,
        archivedAt: null,
        members: {
          some: {
            userId,
            status: 'ACTIVE',
          },
        },
      },
      select: {
        id: true,
        conversation: {
          select: {
            id: true,
          },
        },
      },
    });

    if (!project) {
      throw new AppError(
        404,
        'PROJECT_NOT_FOUND',
        'پروژه پیدا نشد یا عضویت فعال شما در آن وجود ندارد. ابتدا وضعیت عضویت خود را بررسی کنید.'
      );
    }

    if (!project.conversation) {
      throw new AppError(
        409,
        'PROJECT_CONVERSATION_NOT_FOUND',
        'اتاق گفت‌وگوی این پروژه در دسترس نیست. لطفاً موضوع را به مدیر سامانه گزارش دهید.'
      );
    }

    const conversationId = project.conversation.id;

    const existingMembership = await tx.conversationMember.findUnique({
      where: {
        conversationId_userId: {
          conversationId,
          userId,
        },
      },
      select: {
        id: true,
        status: true,
        joinedAt: true,
      },
    });

    if (existingMembership?.status === 'ACTIVE') {
      return {
        projectId,
        conversationId,
        status: 'ACTIVE',
        joinedAt: existingMembership.joinedAt,
        alreadyActive: true,
        projectMembershipPreserved: true,
      };
    }

    // A user who left the conversation cannot rejoin it themselves.
    if (existingMembership?.status === 'LEFT') {
      throw new AppError(
        403,
        'CONVERSATION_REJOIN_FORBIDDEN',
        'شما از این گفت‌وگو خارج شده‌اید و امکان بازگشت خودکار وجود ندارد. برای بازگشت با مالک پروژه تماس بگیرید.'
      );
    }

    // A user who left the conversation cannot rejoin it themselves.
    if (existingMembership?.status === 'LEFT') {
      throw new AppError(
        403,
        'CONVERSATION_REJOIN_FORBIDDEN',
        'شما از این گفت‌وگو خارج شده‌اید و امکان بازگشت خودکار وجود ندارد. برای بازگشت با مالک پروژه تماس بگیرید.'
      );
    }

    const now = new Date();

    const membership = await tx.conversationMember.upsert({
      where: {
        conversationId_userId: {
          conversationId,
          userId,
        },
      },
      create: {
        conversationId,
        userId,
        status: 'ACTIVE',
        joinedAt: now,
        leftAt: null,
      },
      update: {
        status: 'ACTIVE',
        joinedAt: now,
        leftAt: null,
      },
      select: {
        id: true,
        conversationId: true,
        userId: true,
        status: true,
        joinedAt: true,
        leftAt: true,
      },
    });

    return {
      projectId,
      conversationId: membership.conversationId,
      status: membership.status,
      joinedAt: membership.joinedAt,
      leftAt: membership.leftAt,
      alreadyActive: false,
      projectMembershipPreserved: true,
    };
  });
}

export async function getProjectConversationMembership({ projectId, userId }) {
  if (!projectId || !userId) {
    throw new AppError(
      400,
      'INVALID_CONVERSATION_REQUEST',
      'اطلاعات پروژه یا کاربر ناقص است. صفحه را به‌روزرسانی و دوباره تلاش کنید.'
    );
  }

  const project = await prisma.project.findFirst({
    where: {
      id: projectId,
      archivedAt: null,
      members: {
        some: {
          userId,
          status: 'ACTIVE',
        },
      },
    },
    select: {
      id: true,
      conversation: {
        select: {
          id: true,
        },
      },
    },
  });

  if (!project) {
    throw new AppError(
      404,
      'PROJECT_NOT_FOUND',
      'پروژه پیدا نشد یا عضویت فعال شما در آن وجود ندارد. ابتدا وضعیت عضویت خود را بررسی کنید.'
    );
  }

  if (!project.conversation) {
    throw new AppError(
      409,
      'PROJECT_CONVERSATION_NOT_FOUND',
      'اتاق گفت‌وگوی این پروژه در دسترس نیست. لطفاً موضوع را به مدیر سامانه گزارش دهید.'
    );
  }

  const [membership, projectMember, conversationState] = await Promise.all([
    prisma.conversationMember.findUnique({
      where: {
        conversationId_userId: {
          conversationId: project.conversation.id,
          userId,
        },
      },
      select: {
        status: true,
        joinedAt: true,
        leftAt: true,
      },
    }),
    prisma.projectMember.findFirst({
      where: { projectId, userId, status: 'ACTIVE' },
      select: {
        projectRole: {
          select: { key: true, permissions: { select: { permission: true } } },
        },
      },
    }),
    prisma.conversation.findUnique({
      where: { id: project.conversation.id },
      select: { isClosed: true, closedAt: true },
    }),
  ]);

  const status = membership?.status ?? 'LEFT';
  const roleKey = projectMember?.projectRole?.key ?? null;
  const permissions = (projectMember?.projectRole?.permissions ?? []).map(
    (item) => item.permission
  );
  const isClosed = Boolean(conversationState?.isClosed);
  const canManage = canManageConversation(roleKey, permissions);

  return {
    projectId: project.id,
    conversationId: project.conversation.id,
    status,
    isMember: status === 'ACTIVE',
    joinedAt: membership?.joinedAt ?? null,
    leftAt: membership?.leftAt ?? null,
    projectMembershipPreserved: true,
    isClosed,
    closedAt: conversationState?.closedAt ?? null,
    canManage,
    canSend: status === 'ACTIVE' && (!isClosed || canManage),
  };
}

async function getActiveConversationAccess({ db, projectId, userId }) {
  if (
    !db ||
    typeof projectId !== 'string' ||
    !projectId.trim() ||
    typeof userId !== 'string' ||
    !userId.trim()
  ) {
    throw new AppError(
      400,
      'INVALID_CONVERSATION_REQUEST',
      'اطلاعات پروژه یا کاربر معتبر نیست. صفحه را تازه‌سازی و دوباره تلاش کنید.'
    );
  }

  const project = await db.project.findFirst({
    where: {
      id: projectId,
      archivedAt: null,
      members: {
        some: {
          userId,
          status: 'ACTIVE',
        },
      },
    },
    select: {
      id: true,
      members: {
        where: { userId, status: 'ACTIVE' },
        take: 1,
        select: {
          projectRole: {
            select: {
              key: true,
              permissions: { select: { permission: true } },
            },
          },
        },
      },
      conversation: {
        select: {
          id: true,
          isClosed: true,
          members: {
            where: {
              userId,
              status: 'ACTIVE',
            },
            take: 1,
            select: {
              id: true,
            },
          },
        },
      },
    },
  });

  if (!project) {
    throw new AppError(
      404,
      'PROJECT_NOT_FOUND',
      'پروژه پیدا نشد یا عضویت فعال شما در آن وجود ندارد. وضعیت عضویت خود را بررسی کنید.'
    );
  }

  if (!project.conversation) {
    throw new AppError(
      409,
      'PROJECT_CONVERSATION_NOT_FOUND',
      'اتاق گفت‌وگوی این پروژه در دسترس نیست. لطفاً موضوع را به مدیر سامانه گزارش دهید.'
    );
  }

  if (project.conversation.members.length === 0) {
    throw new AppError(
      403,
      'CONVERSATION_MEMBERSHIP_REQUIRED',
      'شما عضو فعال گفت‌وگوی این پروژه نیستید یا قبلاً از آن خارج شده‌اید. برای دسترسی دوباره با مالک پروژه تماس بگیرید.'
    );
  }

  const roleKey = project.members?.[0]?.projectRole?.key ?? null;
  const permissions = (project.members?.[0]?.projectRole?.permissions ?? []).map(
    (item) => item.permission
  );

  return {
    conversationId: project.conversation.id,
    isClosed: Boolean(project.conversation.isClosed),
    roleKey,
    permissions,
    canManage: canManageConversation(roleKey, permissions),
  };
}


export async function sendConversationMessage({
  projectId,
  userId,
  content,
  type,
  topic,
  attachments,
  metadata,
  mentionedUserIds,
}) {
  const normalized = validateMessagePayload({ content, type, attachments, metadata });
  const normalizedTopic = validateTopic(topic, { isProjectConversation: true });

  // مرحله اول: ثبت پیام در تراکنش مستقل
  const { message, conversationId } = await prisma.$transaction(async (tx) => {
    const context = await getActiveConversationAccess({
      db: tx,
      projectId,
      userId,
    });

    if (context.isClosed && !context.canManage) {
      throw new AppError(
        403,
        'CONVERSATION_CLOSED_READ_ONLY',
        'گفت‌وگوی این پروژه توسط مدیر بسته شده است. فقط مدیر می‌تواند پیام ارسال کند.'
      );
    }

    const mentions = await resolveMentions({
      db: tx,
      conversationId: context.conversationId,
      content: normalized.content,
      mentionedUserIds,
    });

    const created = await tx.conversationMessage.create({
      data: {
        conversationId: context.conversationId,
        senderId: userId,
        content: normalized.content,
        type: normalized.type,
        topic: normalizedTopic,
        attachments: normalized.attachments ?? undefined,
        metadata: normalized.metadata ?? undefined,
        mentions,
      },
      select: CHAT_MESSAGE_SELECT,
    });

    return { message: created, conversationId: context.conversationId, mentions };
  });

  const formatted = formatChatMessage(message);

  // مرحله دوم: ارسال اعلان پس از موفقیت تراکنش پیام
  // شکست اعلان نباید باعث شکست ارسال پیام شود.
  try {
    const [project, recipients] = await Promise.all([
      prisma.project.findUnique({
        where: { id: projectId },
        select: { name: true },
      }),

      prisma.conversationMember.findMany({
        where: {
          conversationId,
          status: 'ACTIVE',
          userId: { not: userId },
          user: {
            is: {
              isActive: true,
              projectMemberships: {
                some: { projectId, status: 'ACTIVE' },
              },
            },
          },
        },
        select: { userId: true },
      }),
    ]);

    const title = project?.name
      ? `پیام جدید در پروژه ${project.name}`
      : 'پیام جدید در گفت‌وگوی پروژه';

    const senderName = message.sender?.name || 'یکی از اعضای پروژه';
    const mentionList = message.mentions ?? [];

    for (const recipient of recipients) {
      const isMentioned = mentionList.includes(recipient.userId);
      await createNotification({
        userId: recipient.userId,
        type: isMentioned ? 'CHAT_MENTION' : 'PROJECT_MESSAGE',
        title: isMentioned ? `${senderName} شما را در چت پروژه صدا زد` : title,
        body: isMentioned
          ? 'در گفت‌وگوی پروژه به شما اشاره شد.'
          : `${senderName} پیام جدیدی در گفت‌وگو ارسال کرد.`,
        link: `/projects/${projectId}`,
        targetType: 'PRIVATE_CHAT',
        targetId: message.id,
        metadata: { projectId, conversationId },
      });
    }
  } catch (error) {
    logger.error(
      'Project conversation notification dispatch failed',
      {
        projectId,
        messageId: message.id,
        error: error?.message,
      }
    );
  }

  // Real-time: notify active conversation members in this project room.
  await publishRoomSafe(`project:${projectId}`, 'chat.message.created', {
    scope: 'project',
    projectId,
    conversationId,
    message: formatted,
  });

  return formatted;
}


export async function listConversationMessages({
  projectId,
  userId,
  cursor,
  limit,
}) {
  const take = normalizeLimit(limit);

  const { conversationId } = await getActiveConversationAccess({
    db: prisma,
    projectId,
    userId,
  });

  let cursorMessage = null;

  if (cursor) {
    cursorMessage = await prisma.conversationMessage.findFirst({
      where: {
        id: cursor,
        conversationId,
      },
      select: {
        id: true,
        createdAt: true,
      },
    });

    if (!cursorMessage) {
      throw new AppError(
        400,
        'INVALID_MESSAGE_CURSOR',
        'نقطه ادامه تاریخچه پیام معتبر نیست. صفحه گفت‌وگو را تازه‌سازی و دوباره تلاش کنید.'
      );
    }
  }

  const where = {
    conversationId,
    ...(cursorMessage
      ? {
          OR: [
            { createdAt: { lt: cursorMessage.createdAt } },
            {
              createdAt: cursorMessage.createdAt,
              id: { lt: cursorMessage.id },
            },
          ],
        }
      : {}),
  };

  const messages = await prisma.conversationMessage.findMany({
    where,
    orderBy: [
      { createdAt: 'desc' },
      { id: 'desc' },
    ],
    take: take + 1,
    select: CHAT_MESSAGE_SELECT,
  });

  const hasMore = messages.length > take;
  const page = hasMore ? messages.slice(0, take) : messages;

  // شناسه قدیمی‌ترین پیام همین صفحه، پیش از معکوس‌سازی محاسبه می‌شود.
  const nextCursor = hasMore ? page[page.length - 1].id : null;

  const items = page
    .slice()
    .reverse()
    .map(formatChatMessage);

  return { items, nextCursor, hasMore };
} // <--- آکولاد بسته‌شده اضافه شد

export async function editConversationMessage({
  projectId,
  userId,
  messageId,
  content,
}) {
  const normalizedContent = String(content ?? '').trim();

  if (!messageId) {
    throw new AppError(
      400,
      'INVALID_MESSAGE_ID',
      'شناسه پیام معتبر نیست. صفحه گفت‌وگو را تازه‌سازی و دوباره تلاش کنید.'
    );
  }

  if (!normalizedContent || normalizedContent.length > 10000) {
    throw new AppError(
      400,
      'INVALID_MESSAGE_CONTENT',
      'متن پیام خالی یا بیش از حد طولانی است. متن پیام را اصلاح و دوباره تلاش کنید.'
    );
  }

  const updatedMessage = await prisma.$transaction(async (tx) => {
    const { conversationId } = await getActiveConversationAccess({
      db: tx,
      projectId,
      userId,
    });

    const message = await tx.conversationMessage.findFirst({
      where: {
        id: messageId,
        conversationId,
      },
      select: {
        id: true,
        senderId: true,
        deletedAt: true,
      },
    });

    if (!message) {
      throw new AppError(
        404,
        'MESSAGE_NOT_FOUND',
        'پیام موردنظر در گفت‌وگوی این پروژه پیدا نشد.'
      );
    }

    // کنترل دسترسی: فقط نویسنده پیام مجاز به ویرایش است
    if (message.senderId !== userId) {
      throw new AppError(
        403,
        'MESSAGE_EDIT_FORBIDDEN',
        'فقط نویسنده پیام می‌تواند آن را ویرایش کند.'
      );
    }

    if (message.deletedAt) {
      throw new AppError(
        409,
        'MESSAGE_ALREADY_DELETED',
        'این پیام قبلاً حذف شده و امکان ویرایش آن وجود ندارد.'
      );
    }

    // مدیریت هم‌زمانی با updateMany و چک کردن deletedAt: null
    const updateResult = await tx.conversationMessage.updateMany({
      where: {
        id: messageId,
        conversationId,
        senderId: userId,
        deletedAt: null,
      },
      data: {
        content: normalizedContent,
        editedAt: new Date(),
      },
    });

    if (updateResult.count !== 1) {
      throw new AppError(
        409,
        'MESSAGE_EDIT_CONFLICT',
        'پیام هم‌زمان تغییر کرده یا دیگر قابل ویرایش نیست. تاریخچه گفت‌وگو را تازه‌سازی و دوباره تلاش کنید.'
      );
    }

    const updatedMessage = await tx.conversationMessage.findFirst({
      where: {
        id: messageId,
        conversationId,
      },
      select: CHAT_MESSAGE_SELECT,
    });

    return formatChatMessage(updatedMessage);
  });

  await publishRoomSafe(`project:${projectId}`, 'chat.message.updated', {
    scope: 'project',
    projectId,
    message: updatedMessage,
  });

  return updatedMessage;
}

export async function deleteConversationMessage({
  projectId,
  userId,
  messageId,
  canModerate = false,
}) {
  if (!messageId) {
    throw new AppError(
      400,
      'INVALID_MESSAGE_ID',
      'شناسه پیام معتبر نیست. صفحه گفت‌وگو را تازه‌سازی و دوباره تلاش کنید.'
    );
  }

  const deleted = await prisma.$transaction(async (tx) => {
    const { conversationId } = await getActiveConversationAccess({
      db: tx,
      projectId,
      userId,
    });

    const message = await tx.conversationMessage.findFirst({
      where: {
        id: messageId,
        conversationId,
      },
      select: {
        id: true,
        senderId: true,
        deletedAt: true,
      },
    });

    if (!message) {
      throw new AppError(
        404,
        'MESSAGE_NOT_FOUND',
        'پیام موردنظر در گفت‌وگوی این پروژه پیدا نشد.'
      );
    }

    // کنترل دسترسی: نویسنده پیام یا مدیر گفت‌وگو مجاز به حذف است
    if (message.senderId !== userId && !canModerate) {
      throw new AppError(
        403,
        'MESSAGE_DELETE_FORBIDDEN',
        'فقط نویسنده پیام یا مدیر گفت‌وگو می‌تواند آن را حذف کند.'
      );
    }

    if (message.deletedAt) {
      throw new AppError(
        409,
        'MESSAGE_ALREADY_DELETED',
        'این پیام قبلاً حذف شده است و نیازی به حذف دوباره آن نیست.'
      );
    }

    const deletedAt = new Date();

    // مدیریت هم‌زمانی با updateMany و چک کردن deletedAt: null
    const updateResult = await tx.conversationMessage.updateMany({
      where: {
        id: messageId,
        conversationId,
        ...(canModerate && message.senderId !== userId ? {} : { senderId: userId }),
        deletedAt: null,
      },
      data: {
        deletedAt,
      },
    });

    if (updateResult.count !== 1) {
      throw new AppError(
        409,
        'MESSAGE_DELETE_CONFLICT',
        'وضعیت پیام هم‌زمان تغییر کرده است. تاریخچه گفت‌وگو را تازه‌سازی و دوباره تلاش کنید.'
      );
    }

    const deletedMessage = await tx.conversationMessage.findFirst({
      where: {
        id: messageId,
        conversationId,
      },
      select: CHAT_MESSAGE_SELECT,
    });

    return formatChatMessage(deletedMessage);
  });

  await publishRoomSafe(`project:${projectId}`, 'chat.message.deleted', {
    scope: 'project',
    projectId,
    message: deleted,
  });

  return deleted;
}

export async function removeProjectMember({ projectId, targetUserId, actor }) {
  if (!actor?.permissions?.includes('project:manage_members')) {
    throw new AppError(
      403,
      'PROJECT_PERMISSION_DENIED',
      'شما مجوز حذف عضو از این پروژه را ندارید'
    );
  }

  if (!targetUserId) {
    throw new AppError(400, 'MEMBER_USER_REQUIRED', 'شناسه عضو برای حذف ارسال نشده است');
  }

  const result = await prisma.$transaction(async (tx) => {
    const project = await tx.project.findFirst({
      where: { id: projectId, archivedAt: null },
      select: { id: true, conversation: { select: { id: true } } },
    });
    if (!project) {
      throw new AppError(404, 'PROJECT_NOT_FOUND', 'پروژه موردنظر یافت نشد');
    }

    const member = await tx.projectMember.findUnique({
      where: { projectId_userId: { projectId, userId: targetUserId } },
      select: {
        id: true,
        status: true,
        projectRole: { select: { key: true } },
      },
    });
    if (!member || member.status !== 'ACTIVE') {
      throw new AppError(404, 'PROJECT_MEMBER_NOT_FOUND', 'این کاربر عضو فعال پروژه نیست');
    }
    if (member.projectRole?.key === 'OWNER' || targetUserId === actor.userId) {
      throw new AppError(
        400,
        'PROJECT_MEMBER_REMOVE_FORBIDDEN',
        'امکان حذف مالک پروژه یا خودتان وجود ندارد'
      );
    }

    await tx.projectMember.update({
      where: { id: member.id },
      data: { status: 'REMOVED' },
    });

    if (project.conversation) {
      await tx.conversationMember.upsert({
        where: {
          conversationId_userId: { conversationId: project.conversation.id, userId: targetUserId },
        },
        create: {
          conversationId: project.conversation.id,
          userId: targetUserId,
          status: 'LEFT',
          leftAt: new Date(),
        },
        update: { status: 'LEFT', leftAt: new Date() },
      });
    }

    return {
      projectId,
      userId: targetUserId,
      removed: true,
      conversationId: project.conversation?.id ?? null,
    };
  });

  await removeUserFromRoomSafe(targetUserId, `project:${projectId}`);
  await publishRoomSafe(`project:${projectId}`, 'chat.member.updated', {
    projectId,
    userId: targetUserId,
    status: 'REMOVED',
  });

  return result;
}

export async function setProjectConversationClosed({ projectId, actor, closed }) {
  if (
    !actor?.permissions?.includes('project:manage_members') &&
    actor?.roleKey !== 'OWNER' &&
    actor?.roleKey !== 'MANAGER'
  ) {
    throw new AppError(
      403,
      'PROJECT_PERMISSION_DENIED',
      'فقط مدیر یا مالک پروژه می‌تواند وضعیت گفت‌وگو را تغییر دهد'
    );
  }

  const project = await prisma.project.findFirst({
    where: { id: projectId, archivedAt: null },
    select: { id: true, conversation: { select: { id: true } } },
  });
  if (!project) {
    throw new AppError(404, 'PROJECT_NOT_FOUND', 'پروژه موردنظر یافت نشد');
  }
  if (!project.conversation) {
    throw new AppError(409, 'PROJECT_CONVERSATION_NOT_FOUND', 'اتاق گفت‌وگوی این پروژه پیدا نشد');
  }

  const updated = await prisma.conversation.update({
    where: { id: project.conversation.id },
    data: {
      isClosed: Boolean(closed),
      closedById: closed ? actor.userId : null,
      closedAt: closed ? new Date() : null,
    },
    select: { id: true, isClosed: true, closedAt: true, closedById: true },
  });

  await publishRoomSafe(`project:${projectId}`, 'chat.conversation.updated', {
    scope: 'project',
    projectId,
    conversationId: updated.id,
    isClosed: updated.isClosed,
    closedAt: updated.closedAt,
  });

  return updated;
}

