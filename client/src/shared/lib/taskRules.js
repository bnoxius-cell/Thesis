// Only a task saved in the database (a 24-character id) can be edited or deleted.
export const isStoredTask = (task) => /^[a-f\d]{24}$/i.test(String(task._id));

// Only a task the student made or imported can be posted in a group. A task a group made is the group's.
export const canShareTask = (task) => isStoredTask(task) && !task.group;
