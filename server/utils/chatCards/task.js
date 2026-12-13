import taskModel from '../../models/taskModel.js';
import { ensureShareTemplateForTask } from '../../controllers/taskController.js';
import { isId } from '../httpErrors.js';
import { notFound } from './notFound.js';

export const type = 'task';
export const bodyKey = 'taskId';
export const fields = ['task'];
// Tasks are matched by share tag, which every copy of the same task carries.
export const copies = [taskModel, 'shareTag'];
export const copyKey = (message) => message.task.shareTag;
export const liveFields = ['task.shareTag'];

export const build = async (userId, taskId) => {
    const task = isId(taskId) ? await taskModel.findOne({ _id: taskId, owner: userId }) : null;
    if (!task) return notFound('Task');
    const template = await ensureShareTemplateForTask(task);
    return {
        fields: {
            type,
            task: {
                shareTag: template.shareTag,
                title: task.title,
                course: task.course,
                description: task.description || '',
                dueDate: task.dueDate,
                hours: task.hours,
                difficulty: task.difficulty,
                importance: task.importance,
            },
        },
    };
};

export const texts = ({ task }) => [task.title, task.course, task.description];

export const notice = (message) => ({ type: 'group_task', what: 'a task', title: message.task.title });
