import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  console.log("Clearing all mock data...");
  
  await prisma.simulation.deleteMany({});
  await prisma.job.deleteMany({});
  await prisma.submitQueueItem.deleteMany({});
  await prisma.alpha.deleteMany({});
  await prisma.pipelineRun.deleteMany({});
  
  console.log("Done.");
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
