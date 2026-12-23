// controllers/checklist.controller.ts
//
// Every route runs behind requireTripMember for the path's `tripId`. The checklist stores that id
// as a plain string (models/checklist.model.ts).


import { checklistRoutes } from "../contract/checklist.ts";
import mongoose from "mongoose";
import { HttpError, handle, success, wire } from "../lib/http.ts";
import { bumpRevisionFor, socketServer } from "../lib/revisions.ts";
import { currentUser } from "../middleware/auth.ts";
import { currentTrip, findMember } from "../middleware/membership.ts";
import Checklist from "../models/checklist.model.ts";

const COMPLETED_BY_FIELDS = "name imageUrl";

// POST /api/checklist/addItems/:tripId   (owner or editor)
export const bulkAddChecklistItems = handle(checklistRoutes.addItems, async ({ params, body }, req) => {
  const { tripId } = params;
  const { categoryName, itemNames } = body;
  validateAssignee(req, body.assignedTo);

  let checklist = await Checklist.findOne({ tripId });

  if (!checklist) {
    // A trip's first items: the checklist is created with them.
    checklist = new Checklist({
      tripId,
      categories: [{ name: categoryName, items: itemNames.map((title) => ({ title, assignedTo: body.assignedTo ?? null })) }],
    });
  } else {
    // Category names match case-insensitively.
    const category = checklist.categories.find((cat) => cat.name.toLowerCase() === categoryName.toLowerCase());

    if (category) {
      const existingTitles = category.items.map((item) => item.title.toLowerCase());
      const uniqueNewItems = itemNames
        .filter((title) => !existingTitles.includes(title.toLowerCase()))
        .map((title) => ({ title, assignedTo: body.assignedTo ?? null }));

      if (uniqueNewItems.length === 0) throw new HttpError(400, "Items already exist.");
      category.items.push(...uniqueNewItems);
    } else {
      checklist.categories.push({ name: categoryName, items: itemNames.map((title) => ({ title, assignedTo: body.assignedTo ?? null })) });
    }
  }

  await checklist.save();

  // Everyone in the trip gets the updated categories.
  socketServer(req)?.to(tripId).emit("checklist_updated", checklist.categories);
  await bumpRevisionFor(req, currentTrip(req).trip._id, "checklist");

  return success(wire(checklist));
});

// POST /api/checklist/:tripId/checklist/:categoryId/items/:itemId   { isChecked }
export const toggleItem = handle(checklistRoutes.toggleItem, async ({ params, body }, req) => {
  const { tripId, categoryId, itemId } = params;
  const checklist = await Checklist.findOne({ tripId });
  if (!checklist) throw new HttpError(404, "Checklist item not found");
  const item = checklist.categories.id(categoryId)?.items.id(itemId);
  if (!item) throw new HttpError(404, "Checklist item not found");
  item.isDone = body.isChecked;
  item.completedBy = body.isChecked ? [currentUser(req)._id] : [];
  await checklist.save();
  await checklist.populate("categories.items.completedBy", COMPLETED_BY_FIELDS);
  await checklist.populate("categories.items.assignee", COMPLETED_BY_FIELDS);
  const updatedItem = checklist.categories.id(categoryId)?.items.id(itemId);
  if (!updatedItem) throw new HttpError(404, "Checklist item not found");
  socketServer(req)?.to(tripId).emit("task_toggled", { categoryId, itemId, updatedItem });
  await bumpRevisionFor(req, currentTrip(req).trip._id, "checklist");
  return success(wire(updatedItem));
});

// GET /api/checklist/fetchLists/:tripId
export const getTripChecklist = handle(checklistRoutes.forTrip, async ({ params }) => {
  const { tripId } = params;

  const checklist = await Checklist.findOne({ tripId })
    .populate([
      { path: "categories.items.completedBy", select: COMPLETED_BY_FIELDS },
      { path: "categories.items.assignee", select: COMPLETED_BY_FIELDS },
    ])
    .lean();

  // No checklist yet: an empty one, without `_id` or timestamps.
  if (!checklist) return success({ tripId, categories: [] });

  // Items stored before `completedBy` had a default may lack it.
  const categories = checklist.categories.map((category) => ({
    ...category,
    items: category.items.map((item) => ({
      ...item,
      completedBy: item.completedBy ?? [],
      isDone: item.isDone || Boolean(item.completedBy?.length),
    })),
  }));

  return success(wire({ ...checklist, categories }));
});

function validateAssignee(req: Parameters<typeof currentTrip>[0], assignedTo: string | null | undefined): void {
  if (!assignedTo) return;
  if (!findMember(currentTrip(req).trip, assignedTo)) throw new HttpError(400, "Assignee must be a member of this trip.");
}

export const updateChecklistItem = handle(checklistRoutes.updateItem, async ({ params, body }, req) => {
  const { tripId, itemId } = params;
  validateAssignee(req, body.assignedTo);
  const checklist = await Checklist.findOne({ tripId });
  if (!checklist) throw new HttpError(404, "Checklist item not found");
  const sourceCategory = checklist.categories.find((category) => category.items.id(itemId));
  const item = sourceCategory?.items.id(itemId);
  if (!sourceCategory || !item) throw new HttpError(404, "Checklist item not found");
  if (body.title !== undefined) item.title = body.title;
  if (body.assignedTo !== undefined) {
    item.assignee = body.assignedTo ? new mongoose.Types.ObjectId(body.assignedTo) : null;
  }
  if (body.categoryName && body.categoryName.toLowerCase() !== sourceCategory.name.toLowerCase()) {
    const categoryName = body.categoryName;
    let target = checklist.categories.find((category) => category.name.toLowerCase() === categoryName.toLowerCase());
    if (!target) {
      const newCategory = { name: categoryName, items: [] };
      checklist.categories.push(newCategory);
      target = checklist.categories.find((category) => category.name.toLowerCase() === categoryName.toLowerCase());
      if (!target) throw new Error("Checklist category could not be created.");
    }
    target.items.push(item.toObject());
    sourceCategory.items.pull(itemId);
    if (!sourceCategory.items.length) checklist.categories.pull(sourceCategory._id);
  }
  await checklist.save();
  await checklist.populate("categories.items.assignee", COMPLETED_BY_FIELDS);
  await bumpRevisionFor(req, currentTrip(req).trip._id, "checklist");
  return success(wire(checklist));
});

export const deleteChecklistItem = handle(checklistRoutes.deleteItem, async ({ params }, req) => {
  const { tripId, itemId } = params;
  const checklist = await Checklist.findOne({ tripId });
  if (!checklist) throw new HttpError(404, "Checklist item not found");
  const category = checklist.categories.find((entry) => entry.items.id(itemId));
  if (!category) throw new HttpError(404, "Checklist item not found");
  category.items.pull(itemId);
  if (!category.items.length) checklist.categories.pull(category._id);
  await checklist.save();
  await bumpRevisionFor(req, currentTrip(req).trip._id, "checklist");
  return success(wire(checklist));
});
