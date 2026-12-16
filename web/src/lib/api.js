const BASE = '/api';

export class ApiError extends Error {
  constructor(message, status, code, payload) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.payload = payload;
  }
}

async function request(path, { method = 'GET', body, params, raw } = {}) {
  const query = params
    ? `?${new URLSearchParams(
        Object.entries(params).filter(([, value]) => value !== undefined && value !== null && value !== '')
      ).toString()}`
    : '';
  let response;
  try {
    response = await fetch(`${BASE}${path}${query}`, {
      method,
      credentials: 'same-origin',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError('The service is temporarily unavailable. Please check your connection and try again.', 0, 'NETWORK');
  }
  if (raw) {
    if (!response.ok) throw new ApiError('The requested file could not be downloaded.', response.status);
    return response.blob();
  }
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!response.ok) {
    throw new ApiError(
      (data && (data.error || data.message)) || 'Something went wrong. Please try again.',
      response.status,
      data && data.code,
      data
    );
  }
  return data;
}

const get = (path, params) => request(path, { params });
const post = (path, body) => request(path, { method: 'POST', body });
const patch = (path, body) => request(path, { method: 'PATCH', body });
const put = (path, body) => request(path, { method: 'PUT', body });
const del = (path) => request(path, { method: 'DELETE' });

export const api = {
  public: {
    config: () => get('/public/config'),
    schoolInvitation: (token) => get(`/public/school-invitation/${encodeURIComponent(token)}`),
    submitApplication: (body) => post('/public/applications', body),
    contact: (body) => post('/public/contact', body),
  },
  auth: {
    login: (body) => post('/auth/login', body),
    academyLink: (body) => post('/auth/academy/link', body),
    consumeAcademyLink: (body) => post('/auth/academy/link/consume', body),
    verifyCode: (body) => post('/auth/verify-code', body),
    resendCode: (body) => post('/auth/resend-code', body),
    me: () => get('/auth/me'),
    logout: () => post('/auth/logout'),
    invitation: (token) => get(`/auth/invitation/${encodeURIComponent(token)}`),
    activate: (body) => post('/auth/activate', body),
    forgotPassword: (body) => post('/auth/forgot-password', body),
    resetPassword: (body) => post('/auth/reset-password', body),
    changePassword: (body) => post('/auth/change-password', body),
    requestProfileLink: (body) => post('/auth/request-profile-link', body),
    profileLink: (token) => get(`/auth/profile-link/${encodeURIComponent(token)}`),
    updateProfileDetails: (body) => post('/auth/profile-update', body),
  },
  academy: {
    overview: () => get('/academy/overview'),
    analytics: (params) => get('/academy/analytics', params),
    schools: (params) => get('/academy/schools', params),
    school: (id) => get(`/academy/schools/${id}`),
    suspendSchool: (id, body) => post(`/academy/schools/${id}/suspend`, body),
    restoreSchool: (id) => post(`/academy/schools/${id}/restore`),
    archiveSchool: (id, body) => post(`/academy/schools/${id}/archive`, body),
    applications: (params) => get('/academy/applications', params),
    approveApplication: (id) => post(`/academy/applications/${id}/approve`),
    rejectApplication: (id, body) => post(`/academy/applications/${id}/reject`, body),
    requestInfo: (id, body) => post(`/academy/applications/${id}/request-info`, body),
    invitations: () => get('/academy/invitations'),
    createInvitation: (body) => post('/academy/invitations', body),
    revokeInvitation: (id) => post(`/academy/invitations/${id}/revoke`),
    staff: () => get('/academy/staff'),
    createStaff: (body) => post('/academy/staff', body),
    updateStaff: (id, body) => patch(`/academy/staff/${id}`, body),
    audit: (params) => get('/academy/audit', params),
    settings: () => get('/academy/settings'),
    updateSettings: (body) => put('/academy/settings', body),
    emailSettings: () => get('/academy/email-settings'),
    updateEmailSettings: (body) => put('/academy/email-settings', body),
    testEmailSettings: (body) => post('/academy/email-settings/test', body),
    health: () => get('/academy/health'),
  },
  school: {
    profile: () => get('/school/profile'),
    updateProfile: (body) => patch('/school/profile', body),
    overview: () => get('/school/overview'),
    staff: () => get('/school/staff'),
    inviteStaff: (body) => post('/school/staff/invitations', body),
    revokeStaffInvitation: (id) => post(`/school/staff/invitations/${id}/revoke`),
    updateStaff: (id, body) => patch(`/school/staff/${id}`, body),
    departments: () => get('/school/departments'),
    createDepartment: (body) => post('/school/departments', body),
    updateDepartment: (id, body) => patch(`/school/departments/${id}`, body),
    deleteDepartment: (id) => del(`/school/departments/${id}`),
    classrooms: () => get('/school/classrooms'),
    createClassroom: (body) => post('/school/classrooms', body),
    updateClassroom: (id, body) => patch(`/school/classrooms/${id}`, body),
    deleteClassroom: (id) => del(`/school/classrooms/${id}`),
    announcements: () => get('/school/announcements'),
    createAnnouncement: (body) => post('/school/announcements', body),
    analytics: () => get('/school/analytics'),
  },
  students: {
    list: (params) => get('/school/students', params),
    get: (id) => get(`/school/students/${id}`),
    create: (body) => post('/school/students', body),
    update: (id, body) => patch(`/school/students/${id}`, body),
    setStatus: (id, body) => post(`/school/students/${id}/status`, body),
    lookup: (q) => get('/school/students/lookup', { q }),
    addGuardian: (id, body) => post(`/school/students/${id}/guardians`, body),
    importPreview: (body) => post('/school/students/import/preview', body),
    importCommit: (body) => post('/school/students/import/commit', body),
    importTemplate: (fields) =>
      request(`/school/students/import/template${fields?.length ? `?fields=${fields.join(',')}` : ''}`, { raw: true }),
  },
  teaching: {
    overview: () => get('/teaching/overview'),
    classrooms: () => get('/teaching/classrooms'),
    classroomStudents: (id) => get(`/teaching/classrooms/${id}/students`),
    attendance: (params) => get('/teaching/attendance', params),
    saveAttendance: (body) => post('/teaching/attendance', body),
    academics: (params) => get('/teaching/academics', params),
    createAcademic: (body) => post('/teaching/academics', body),
  },
  welfare: {
    healthStudents: (params) => get('/welfare/health/students', params),
    healthStudent: (id) => get(`/welfare/health/students/${id}`),
    saveHealthRecord: (id, body) => put(`/welfare/health/students/${id}/record`, body),
    addHealthVisit: (id, body) => post(`/welfare/health/students/${id}/visits`, body),
    discipline: (params) => get('/welfare/discipline', params),
    createDiscipline: (body) => post('/welfare/discipline', body),
    disciplineRecord: (id) => get(`/welfare/discipline/${id}`),
    addDisciplineAction: (id, body) => post(`/welfare/discipline/${id}/actions`, body),
    setDisciplineStatus: (id, body) => post(`/welfare/discipline/${id}/status`, body),
  },
  parent: {
    overview: () => get('/parent/overview'),
    children: () => get('/parent/children'),
    child: (id) => get(`/parent/children/${id}`),
    childAttendance: (id, params) => get(`/parent/children/${id}/attendance`, params),
    updateProfile: (body) => patch('/parent/profile', body),
    announcements: () => get('/parent/announcements'),
    permissions: () => get('/parent/permissions'),
    createPermission: (body) => post('/parent/permissions', body),
    cancelPermission: (id) => post(`/parent/permissions/${id}/cancel`),
  },
  permissions: {
    list: (params) => get('/permissions', params),
    create: (body) => post('/permissions', body),
    decide: (id, body) => post(`/permissions/${id}/decide`, body),
    cancel: (id) => post(`/permissions/${id}/cancel`),
  },
  comms: {
    notifications: () => get('/notifications'),
    readNotification: (id) => post(`/notifications/${id}/read`),
    readAll: () => post('/notifications/read-all'),
    announcements: () => get('/announcements'),
    createAnnouncement: (body) => post('/announcements', body),
    directory: () => get('/directory'),
    messages: () => get('/messages'),
    thread: (threadId) => get(`/messages/thread/${threadId}`),
    sendMessage: (body) => post('/messages', body),
    reply: (threadId, body) => post(`/messages/thread/${threadId}/reply`, body),
  },
};
