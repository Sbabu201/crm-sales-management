const userService = require('../services/userService');
const ApiResponse = require('../utils/ApiResponse');
const asyncHandler = require('../utils/asyncHandler');

const createUser = asyncHandler(async (req, res) => {
  const user = await userService.createUser(req.body);
  return ApiResponse.created(res, 'User created successfully', user);
});

const getUsers = asyncHandler(async (req, res) => {
  const { items, pagination } = await userService.getUsers(req.query);
  return ApiResponse.ok(res, 'Users fetched successfully', items, { pagination });
});

const getTeamUsers = asyncHandler(async (req, res) => {
  const members = await userService.getTeamUsers(req.user, req.query);
  return ApiResponse.ok(res, 'Team sales executives fetched successfully', members);
});

const getUserById = asyncHandler(async (req, res) => {
  const user = await userService.getUserById(req.params.id);
  return ApiResponse.ok(res, 'User fetched successfully', user);
});

const updateUser = asyncHandler(async (req, res) => {
  const user = await userService.updateUser(req.params.id, req.body, req.user);
  return ApiResponse.ok(res, 'User updated successfully', user);
});

const updateUserStatus = asyncHandler(async (req, res) => {
  const user = await userService.updateUserStatus(
    req.params.id,
    req.body.isActive,
    req.user
  );
  return ApiResponse.ok(
    res,
    `User ${user.isActive ? 'activated' : 'deactivated'} successfully`,
    user
  );
});

const deleteUser = asyncHandler(async (req, res) => {
  await userService.deleteUser(req.params.id, req.user);
  return ApiResponse.ok(res, 'User deleted successfully', null);
});

module.exports = {
  createUser,
  getUsers,
  getTeamUsers,
  getUserById,
  updateUser,
  updateUserStatus,
  deleteUser,
};
