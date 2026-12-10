"use strict";
/*
 * AP resource hub data.
 *
 * This module stores links, labels and short original descriptions only. It
 * contains no College Board questions, rubrics, videos or other copied
 * material. AP Classroom content is account-gated and is never fetched by the
 * plugin; the user opens it in a browser.
 *
 * Links were checked on 2026-10-29. AP Daily has been folded into AP Videos in
 * AP Classroom, so no separate AP Daily URL is shipped.
 */

const { t } = require("./strings");

const AP_RESOURCES_CHECKED_ON = "2026-10-29";

/* Getters so a language switch is read at render time, not at load time. */
const AP_RESOURCE_TYPES = {
  get course() {
    return t("ap-resources_0016");
  },
  get exam() {
    return t("ap-resources_0017");
  },
  get practice() {
    return t("ap-resources_0018");
  },
  get students() {
    return t("ap-resources_0019");
  },
  get account() {
    return t("ap-resources_0020");
  },
  get calendar() {
    return t("ap-resources_0021");
  },
};

const AP_RESOURCE_COURSES = [
  {
    id: "ap-biology",
    name: "AP Biology",
    slug: "ap-biology",
    studentsSlug: "ap-biology",
  },
  {
    id: "ap-calculus-ab",
    name: "AP Calculus AB",
    slug: "ap-calculus-ab",
    studentsSlug: "ap-calculus-ab",
  },
  {
    id: "ap-english-language",
    name: "AP English Language and Composition",
    slug: "ap-english-language-and-composition",
    studentsSlug: "ap-english-language-and-composition",
  },
  {
    id: "ap-us-history",
    name: "AP United States History",
    slug: "ap-united-states-history",
    studentsSlug: "ap-united-states-history",
  },
  {
    id: "ap-world-history",
    name: "AP World History: Modern",
    slug: "ap-world-history",
    studentsSlug: "ap-world-history",
  },
  {
    id: "ap-chemistry",
    name: "AP Chemistry",
    slug: "ap-chemistry",
    studentsSlug: "ap-chemistry",
  },
  {
    id: "ap-calculus-bc",
    name: "AP Calculus BC",
    slug: "ap-calculus-bc",
    studentsSlug: "ap-calculus-bc",
  },
  {
    id: "ap-statistics",
    name: "AP Statistics",
    slug: "ap-statistics",
    studentsSlug: "ap-statistics",
  },
];

/** The three policy lines, read in the active language each time they are drawn. */
function apResourcePolicy() {
  return [t("ap-resources_0013"), t("ap-resources_0014"), t("ap-resources_0015")];
}

function apCentral(slug, suffix) {
  return `https://apcentral.collegeboard.org/courses/${slug}${suffix || ""}`;
}

function apStudents(slug) {
  return `https://apstudents.collegeboard.org/courses/${slug}`;
}

/** Return the ordered "start here" set for one supported AP course. */
function resourcesForCourse(courseId) {
  const course = AP_RESOURCE_COURSES.find((item) => item.id === courseId) || AP_RESOURCE_COURSES[0];
  return {
    course,
    checkedOn: AP_RESOURCES_CHECKED_ON,
    resources: [
      {
        id: "course-page",
        type: "course",
        title: t("ap-resources_0001", { course: course.name }),
        description: t("ap-resources_0012"),
        url: apCentral(course.slug),
      },
      {
        id: "exam-format",
        type: "exam",
        title: t("ap-resources_0002"),
        description: t("ap-resources_0003"),
        url: apCentral(course.slug, "/exam"),
      },
      {
        id: "released-frqs",
        type: "practice",
        title: t("ap-resources_0004"),
        description: t("ap-resources_0005"),
        url: apCentral(course.slug, "/exam/past-exam-questions"),
      },
      {
        id: "ap-students",
        type: "students",
        title: t("ap-resources_0006", { course: course.name }),
        description: t("ap-resources_0007"),
        url: apStudents(course.studentsSlug),
      },
      {
        id: "ap-classroom",
        type: "account",
        title: t("ap-resources_0008"),
        description: t("ap-resources_0009"),
        url: "https://apclassroom.collegeboard.org/",
      },
      {
        id: "exam-calendar",
        type: "calendar",
        title: t("ap-resources_0010"),
        description: t("ap-resources_0011"),
        url: "https://apstudents.collegeboard.org/exam-calendar",
      },
    ],
  };
}

/** All resources across courses, deduplicated by URL, for tests and exports. */
function allResources() {
  const seen = new Set();
  const out = [];
  for (const course of AP_RESOURCE_COURSES) {
    for (const resource of resourcesForCourse(course.id).resources) {
      if (seen.has(resource.url)) continue;
      seen.add(resource.url);
      out.push({ ...resource, course: course.id });
    }
  }
  return out;
}

function resourceTypeLabel(type) {
  return AP_RESOURCE_TYPES[type] || t("ap-resources_0022");
}

module.exports = {
  AP_RESOURCES_CHECKED_ON,
  AP_RESOURCE_COURSES,
  /* Kept for callers that read the list once (tests); the view calls the function. */
  get AP_RESOURCE_POLICY() {
    return apResourcePolicy();
  },
  AP_RESOURCE_TYPES,
  allResources,
  apResourcePolicy,
  resourceTypeLabel,
  resourcesForCourse,
};
