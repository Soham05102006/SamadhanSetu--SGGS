"use client";

import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { VRM, VRMLoaderPlugin, VRMUtils } from "@pixiv/three-vrm";
import type { AvatarController, AvatarPoseSnapshot } from "@/lib/interviewer/avatar-controller";

interface ProceduralRig {
  root: THREE.Group;
  torso: THREE.Group;
  neck: THREE.Group;
  head: THREE.Group;
  leftEyeGroup: THREE.Group;
  rightEyeGroup: THREE.Group;
  leftEyelid: THREE.Mesh;
  rightEyelid: THREE.Mesh;
  leftBrow: THREE.Mesh;
  rightBrow: THREE.Mesh;
  jaw: THREE.Group;
  mouthCavity: THREE.Mesh;
  upperLip: THREE.Mesh;
  lowerLip: THREE.Mesh;
}

/**
 * Refined 3D Procedural Adult Indian Female Help-Desk Representative
 * used as a development fallback when /models/interviewer.vrm is not supplied.
 * Uses natural human facial proportions, warm Indian skin tone, dark brown eyes,
 * neat bun hairstyle, and formal Indian civic attire.
 */
function buildIndianFemaleRepresentativeRig(): ProceduralRig {
  const root = new THREE.Group();

  const skinMat = new THREE.MeshPhysicalMaterial({
    color: 0xc88c68,
    roughness: 0.48,
    metalness: 0.02,
    clearcoat: 0.08,
    clearcoatRoughness: 0.65,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: 0x181412,
    roughness: 0.62,
    metalness: 0.08,
  });
  const kurtaMat = new THREE.MeshStandardMaterial({
    color: 0x142b4a,
    roughness: 0.68,
    metalness: 0.05,
  });
  const dupattaMat = new THREE.MeshStandardMaterial({
    color: 0xf7ecdf,
    roughness: 0.55,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0xd9561f,
    roughness: 0.35,
    metalness: 0.15,
  });

  // 1. Upper-body & shoulders (formal Indian kurta-blazer + cream stole)
  const torso = new THREE.Group();
  const chest = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.21, 0.52, 36),
    kurtaMat
  );
  chest.scale.set(1.15, 1, 0.68);
  chest.position.y = -0.37;
  torso.add(chest);

  const shoulders = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.082, 0.38, 16, 24),
    kurtaMat
  );
  shoulders.rotation.z = Math.PI / 2;
  shoulders.scale.set(1, 1, 0.78);
  shoulders.position.y = -0.15;
  torso.add(shoulders);

  // Cream formal stole / collar
  const stoleLeft = new THREE.Mesh(
    new THREE.BoxGeometry(0.068, 0.36, 0.025),
    dupattaMat
  );
  stoleLeft.position.set(-0.078, -0.27, 0.155);
  stoleLeft.rotation.z = -0.12;
  stoleLeft.rotation.x = -0.06;
  const stoleRight = stoleLeft.clone();
  stoleRight.position.x = 0.078;
  stoleRight.rotation.z = 0.12;
  torso.add(stoleLeft, stoleRight);

  // SamadhanSetu Terracotta Emblem Pin
  const emblemPin = new THREE.Mesh(
    new THREE.CylinderGeometry(0.018, 0.018, 0.008, 20),
    accentMat
  );
  emblemPin.rotation.x = Math.PI / 2;
  emblemPin.position.set(0.14, -0.22, 0.168);
  torso.add(emblemPin);

  root.add(torso);

  // 2. Natural slender neck
  const neck = new THREE.Group();
  neck.position.set(0, -0.07, 0);
  const neckMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.062, 0.074, 0.15, 24),
    skinMat
  );
  neckMesh.position.y = 0.04;
  neck.add(neckMesh);
  root.add(neck);

  // 3. Adult Female Head with natural oval proportions & jawline
  const head = new THREE.Group();
  head.position.set(0, 0.155, 0.01);

  // Cranium + sculpted lower face
  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.175, 40, 36), skinMat);
  cranium.scale.set(0.86, 1.12, 0.94);
  head.add(cranium);

  const cheekLeft = new THREE.Mesh(new THREE.SphereGeometry(0.068, 20, 20), skinMat);
  cheekLeft.scale.set(0.85, 0.9, 0.75);
  cheekLeft.position.set(-0.072, -0.025, 0.095);
  const cheekRight = cheekLeft.clone();
  cheekRight.position.x = 0.072;
  head.add(cheekLeft, cheekRight);

  const chin = new THREE.Mesh(new THREE.SphereGeometry(0.062, 24, 20), skinMat);
  chin.scale.set(0.95, 0.85, 0.82);
  chin.position.set(0, -0.132, 0.098);
  head.add(chin);

  // Professional Hair: center/side-parted crown + neat low bun
  const hairCrown = new THREE.Mesh(
    new THREE.SphereGeometry(0.184, 36, 28, 0, Math.PI * 2, 0, Math.PI * 0.58),
    hairMat
  );
  hairCrown.scale.set(0.88, 1.12, 0.97);
  hairCrown.position.set(0, 0.022, -0.015);
  hairCrown.rotation.x = -0.2;
  head.add(hairCrown);

  const hairBack = new THREE.Mesh(new THREE.SphereGeometry(0.165, 28, 24), hairMat);
  hairBack.scale.set(0.86, 1.02, 0.72);
  hairBack.position.set(0, -0.02, -0.075);
  head.add(hairBack);

  const hairBun = new THREE.Mesh(new THREE.SphereGeometry(0.072, 24, 20), hairMat);
  hairBun.scale.set(1.05, 0.95, 0.85);
  hairBun.position.set(0, -0.055, -0.195);
  head.add(hairBun);

  // Subtle traditional bindi
  const bindi = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0045, 0.0045, 0.002, 14),
    accentMat
  );
  bindi.rotation.x = Math.PI / 2;
  bindi.position.set(0, 0.062, 0.164);
  head.add(bindi);

  // Ears
  const earGeo = new THREE.SphereGeometry(0.028, 14, 14);
  const leftEar = new THREE.Mesh(earGeo, skinMat);
  leftEar.scale.set(0.42, 1.05, 0.65);
  leftEar.position.set(-0.152, -0.012, -0.005);
  const rightEar = leftEar.clone();
  rightEar.position.x = 0.152;
  head.add(leftEar, rightEar);

  // Sculpted Nose Bridge & Tip
  const noseBridge = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.012, 0.048, 8, 12),
    skinMat
  );
  noseBridge.rotation.x = -0.18;
  noseBridge.position.set(0, 0.005, 0.162);
  const noseTip = new THREE.Mesh(new THREE.SphereGeometry(0.016, 14, 14), skinMat);
  noseTip.scale.set(1.05, 0.82, 0.95);
  noseTip.position.set(0, -0.026, 0.174);
  head.add(noseBridge, noseTip);

  // Realistic Dark Brown Eyes with Iris, Pupil, Sclera, and Eyelid
  const scleraMat = new THREE.MeshStandardMaterial({ color: 0xf9f7f4, roughness: 0.18 });
  const irisMat = new THREE.MeshStandardMaterial({ color: 0x3b2214, roughness: 0.22 });
  const pupilMat = new THREE.MeshStandardMaterial({ color: 0x0d0907, roughness: 0.1 });

  const makeEye = (x: number) => {
    const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.024, 22, 18), scleraMat);
    sclera.scale.set(1.18, 0.78, 0.58);
    sclera.position.set(x, 0.038, 0.142);
    head.add(sclera);

    const eyeGroup = new THREE.Group();
    eyeGroup.position.set(x, 0.038, 0.152);

    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.0115, 18, 18), irisMat);
    iris.scale.set(1, 1, 0.45);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.0058, 14, 14), pupilMat);
    pupil.position.z = 0.0038;
    eyeGroup.add(iris, pupil);
    head.add(eyeGroup);

    const eyelid = new THREE.Mesh(
      new THREE.SphereGeometry(0.0265, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.52),
      skinMat
    );
    eyelid.scale.set(1.2, 0.84, 0.65);
    eyelid.position.set(x, 0.039, 0.143);
    eyelid.rotation.x = -Math.PI * 0.44;
    head.add(eyelid);

    return { eyeGroup, eyelid };
  };

  const leftEye = makeEye(-0.056);
  const rightEye = makeEye(0.056);

  // Natural Arched Eyebrows
  const browGeo = new THREE.CapsuleGeometry(0.0045, 0.046, 6, 12);
  const leftBrow = new THREE.Mesh(browGeo, hairMat);
  leftBrow.rotation.z = Math.PI / 2 - 0.1;
  leftBrow.position.set(-0.056, 0.072, 0.153);
  const rightBrow = new THREE.Mesh(browGeo, hairMat);
  rightBrow.rotation.z = Math.PI / 2 + 0.1;
  rightBrow.position.set(0.056, 0.072, 0.153);
  head.add(leftBrow, rightBrow);

  // Natural Lips & Articulated Jaw for Visemes
  const jaw = new THREE.Group();
  jaw.position.set(0, -0.068, 0.095);

  const cavityMat = new THREE.MeshStandardMaterial({ color: 0x3f181a, roughness: 0.9 });
  const lipMat = new THREE.MeshStandardMaterial({ color: 0xa55852, roughness: 0.42 });

  const mouthCavity = new THREE.Mesh(new THREE.SphereGeometry(0.026, 18, 14), cavityMat);
  mouthCavity.scale.set(1.15, 0.08, 0.45);
  mouthCavity.position.set(0, -0.015, 0.055);
  jaw.add(mouthCavity);

  const upperLip = new THREE.Mesh(new THREE.CapsuleGeometry(0.0055, 0.042, 8, 14), lipMat);
  upperLip.rotation.z = Math.PI / 2;
  upperLip.position.set(0, -0.078, 0.155);
  head.add(upperLip);

  const lowerLip = new THREE.Mesh(new THREE.CapsuleGeometry(0.0062, 0.036, 8, 14), lipMat);
  lowerLip.rotation.z = Math.PI / 2;
  lowerLip.position.set(0, -0.022, 0.06);
  jaw.add(lowerLip);

  head.add(jaw);
  neck.add(head);

  return {
    root,
    torso,
    neck,
    head,
    leftEyeGroup: leftEye.eyeGroup,
    rightEyeGroup: rightEye.eyeGroup,
    leftEyelid: leftEye.eyelid,
    rightEyelid: rightEye.eyelid,
    leftBrow,
    rightBrow,
    jaw,
    mouthCavity,
    upperLip,
    lowerLip,
  };
}

function applyPoseToVrm(vrm: VRM, pose: AvatarPoseSnapshot) {
  const em = vrm.expressionManager;
  if (em) {
    em.setValue("blinkLeft", pose.blinkLeft);
    em.setValue("blinkRight", pose.blinkRight);
    em.setValue("aa", pose.visemes.A + pose.visemes.B * 0.25 + pose.visemes.P * 0.2);
    em.setValue("ee", pose.visemes.E + pose.visemes.F * 0.35 + pose.visemes.V * 0.35);
    em.setValue("ih", pose.visemes.I);
    em.setValue("oh", pose.visemes.O);
    em.setValue("ou", pose.visemes.U);
    em.setValue("happy", pose.happyWeight);
    em.setValue("sad", pose.concernedWeight * 0.65);
  }
  const headBone = vrm.humanoid?.getNormalizedBoneNode("head");
  if (headBone) {
    headBone.rotation.set(pose.headPitch, pose.headYaw, pose.headRoll);
  }
  const neckBone = vrm.humanoid?.getNormalizedBoneNode("neck");
  if (neckBone) {
    neckBone.rotation.set(pose.neckPitch, pose.headYaw * 0.35, pose.headRoll * 0.35);
  }
  const spineBone = vrm.humanoid?.getNormalizedBoneNode("spine");
  if (spineBone) {
    spineBone.position.y = pose.breathingOffset;
  }
}

function applyPoseToProceduralRig(rig: ProceduralRig, pose: AvatarPoseSnapshot) {
  rig.torso.position.y = pose.breathingOffset;
  rig.neck.rotation.set(pose.neckPitch, pose.headYaw * 0.32, pose.headRoll * 0.32);
  rig.head.rotation.set(pose.headPitch, pose.headYaw, pose.headRoll);

  // Eye blinking
  const lidClosedRot = Math.PI * 0.08;
  const lidOpenRot = -Math.PI * 0.44;
  rig.leftEyelid.rotation.x = lidOpenRot + (lidClosedRot - lidOpenRot) * pose.blinkLeft;
  rig.rightEyelid.rotation.x = lidOpenRot + (lidClosedRot - lidOpenRot) * pose.blinkRight;

  // Independent Eye Gaze
  rig.leftEyeGroup.position.x = -0.056 + pose.gazeX * 0.011;
  rig.leftEyeGroup.position.y = 0.038 + pose.gazeY * 0.009;
  rig.rightEyeGroup.position.x = 0.056 + pose.gazeX * 0.011;
  rig.rightEyeGroup.position.y = 0.038 + pose.gazeY * 0.009;

  // Subtle Eyebrow Expression
  const browLift =
    pose.happyWeight * 0.006 - pose.concernedWeight * 0.008 + pose.attentiveWeight * 0.004;
  rig.leftBrow.position.y = 0.072 + browLift;
  rig.rightBrow.position.y = 0.072 + browLift;

  // Viseme Lip & Jaw Sync
  const openAmt = Math.max(0, pose.jawOpen * (1 - pose.lipPress * 0.72));
  rig.jaw.rotation.x = openAmt * 0.3;
  rig.mouthCavity.scale.set(
    Math.max(0.55, 1.05 + pose.mouthWidth * 0.4 - pose.mouthRound * 0.45),
    Math.max(0.06, openAmt * 0.85),
    0.45
  );
  rig.upperLip.scale.y = Math.max(0.68, 1 + pose.mouthWidth * 0.28 - pose.mouthRound * 0.32);
  rig.lowerLip.scale.y = Math.max(0.68, 1 + pose.mouthWidth * 0.24 - pose.mouthRound * 0.32);
  rig.upperLip.position.y = -0.078 + pose.happyWeight * 0.003;
}

export function AvatarCanvas({
  controller,
  vrmUrl = "/models/interviewer.vrm",
  lowQuality = false,
  onModelStatus,
}: {
  controller: AvatarController;
  vrmUrl?: string;
  lowQuality?: boolean;
  onModelStatus?: (mode: "VRM" | "RIGGED_3D_FALLBACK") => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [modelMode, setModelMode] = useState<"LOADING" | "VRM" | "RIGGED_3D_FALLBACK">("LOADING");

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = container.clientWidth || 480;
    const height = container.clientHeight || 420;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(26, width / height, 0.1, 20);
    camera.position.set(0, 0.1, 1.38);

    const renderer = new THREE.WebGLRenderer({
      antialias: !lowQuality,
      alpha: true,
      powerPreference: lowQuality ? "low-power" : "high-performance",
    });
    renderer.setPixelRatio(lowQuality ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    // Three-point studio lighting for natural skin & formal attire depth
    const keyLight = new THREE.DirectionalLight(0xfff4e6, 2.0);
    keyLight.position.set(1.4, 2.0, 2.6);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xdce8ff, 0.9);
    fillLight.position.set(-1.8, 0.6, 1.6);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xffe6cc, 0.7);
    rimLight.position.set(0, 1.5, -2.2);
    scene.add(rimLight);

    const ambient = new THREE.AmbientLight(0xffffff, 0.7);
    scene.add(ambient);

    let vrmInstance: VRM | null = null;
    let proceduralRig: ProceduralRig | null = null;
    let disposed = false;

    const loader = new GLTFLoader();
    loader.register((parser) => new VRMLoaderPlugin(parser));

    loader.load(
      vrmUrl,
      (gltf) => {
        if (disposed) return;
        const vrm = gltf.userData.vrm as VRM | undefined;
        if (vrm) {
          VRMUtils.removeUnnecessaryVertices(gltf.scene);
          VRMUtils.combineSkeletons(gltf.scene);
          vrm.scene.rotation.y = Math.PI;
          vrm.scene.position.set(0, -1.25, 0);
          scene.add(vrm.scene);
          vrmInstance = vrm;
          setModelMode("VRM");
          onModelStatus?.("VRM");
        } else {
          proceduralRig = buildIndianFemaleRepresentativeRig();
          scene.add(proceduralRig.root);
          setModelMode("RIGGED_3D_FALLBACK");
          onModelStatus?.("RIGGED_3D_FALLBACK");
        }
      },
      undefined,
      () => {
        if (disposed) return;
        proceduralRig = buildIndianFemaleRepresentativeRig();
        scene.add(proceduralRig.root);
        setModelMode("RIGGED_3D_FALLBACK");
        onModelStatus?.("RIGGED_3D_FALLBACK");
      }
    );

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 480;
      const h = container.clientHeight || 420;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener("resize", handleResize);

    let lastTime = performance.now();
    let rafId = 0;

    const animate = (now: number) => {
      if (disposed) return;
      const dt = (now - lastTime) / 1000;
      lastTime = now;

      const pose = controller.update(dt);
      if (vrmInstance) {
        applyPoseToVrm(vrmInstance, pose);
        vrmInstance.update(dt);
      } else if (proceduralRig) {
        applyPoseToProceduralRig(proceduralRig, pose);
      }

      renderer.render(scene, camera);
      rafId = requestAnimationFrame(animate);
    };
    rafId = requestAnimationFrame(animate);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", handleResize);
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [controller, vrmUrl, lowQuality, onModelStatus]);

  return (
    <div className="relative w-full h-full min-h-[300px] sm:min-h-[380px] flex items-center justify-center">
      <div
        ref={containerRef}
        className="w-full h-full"
        aria-label="3D AI Virtual Grievance Interviewer"
      />
      {modelMode === "RIGGED_3D_FALLBACK" && (
        <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-full bg-[#F7ECDF]/90 border border-[#E8D7C3] text-[10px] font-medium text-[#7A7068]">
          Dev 3D Representative (Supply /models/interviewer.vrm for studio VRM)
        </span>
      )}
    </div>
  );
}
